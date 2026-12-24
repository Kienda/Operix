import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  IsInt,
  IsOptional,
  Min,
  Max,
  IsBoolean,
  IsEmail,
  IsIn,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { createHash, randomBytes } from 'node:crypto';
import { MODULE_DEFINITIONS } from '@operix/permissions';
import { DatabaseService } from './database.module';
import { RequirePermissions } from '../security/permissions.decorator';
import { ensureCompanyRoles } from './company-roles';
import type { AuthenticatedRequest } from '../security/request-context';
import { jsonObject } from '../security/authorization';
import { SubscriptionBillingService, digest } from './subscription-billing.service';
import { serializable } from './transaction';
import { BUSINESS_PROFILES } from './business-profiles';
import { parseEntitlements } from './entitlements';
import { actionMail, MailService } from './mail.service';
import { config } from './config';
import { commercialPolicy } from './commercial-policy';

class CompanyDto {
  @IsOptional() @IsBoolean() draft?: boolean;
  @IsUUID() requestId!: string;
  @IsString() @MinLength(2) @MaxLength(120) name!: string;
  @IsString() @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/) @MaxLength(80) slug!: string;
  @IsEmail() @MaxLength(254) administratorEmail!: string;
  @IsUUID() planId!: string;
  @IsInt() @Min(1) @Max(120) periodMonths!: number;
  @IsIn(Object.keys(BUSINESS_PROFILES)) industry!: string;
  @IsIn(['en', 'fr']) language!: string;
  @IsString() @MaxLength(80) timezone!: string;
}
class InviteDto {
  @IsEmail() @MaxLength(254) email!: string;
}
class ModuleDto {
  @IsBoolean() enabled!: boolean;
  @IsString() @MinLength(5) @MaxLength(1000) reason!: string;
}

@Controller('platform/launch/companies')
export class LaunchCompaniesController {
  constructor(
    private readonly db: DatabaseService,
    private readonly billing: SubscriptionBillingService,
    private readonly mail: MailService,
  ) {}

  @RequirePermissions('platform.organizations.view')
  @Get()
  async list(@Req() req: AuthenticatedRequest) {
    const settings = await this.billing.control(req.auth);
    const companies = await this.db.organization.findMany({
      where: { id: { not: settings.organizationId } },
      take: 200,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        slug: true,
        status: true,
        defaultCurrency: true,
        timezone: true,
        settings: true,
        createdAt: true,
        subscriptions: {
          take: 1,
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            status: true,
            endsAt: true,
            graceEndsAt: true,
            agreement: true,
            plan: { select: { id: true, name: true } },
          },
        },
        enabledModules: {
          select: { module: { select: { key: true, name: true } }, enabled: true },
        },
      },
    });
    return companies.map(({ settings, ...company }) => ({
      ...company,
      business: jsonObject(settings).business ?? {},
    }));
  }
  @RequirePermissions('platform.organizations.create')
  @Post()
  async create(@Body() body: CompanyDto, @Req() req: AuthenticatedRequest) {
    if (config().mail.driver !== 'smtp')
      throw new ServiceUnavailableException(
        'SMTP must be configured for controlled company onboarding',
      );
    try {
      new Intl.DateTimeFormat('en', { timeZone: body.timezone });
    } catch {
      throw new BadRequestException('Invalid timezone');
    }
    const email = body.administratorEmail.trim().toLowerCase();
    const hash = digest({ ...body, administratorEmail: email });
    const rawToken = randomBytes(32).toString('base64url');
    const result = await this.billing.retryUnique(() =>
      serializable(this.db, async (tx) => {
        const settings = await this.billing.control(req.auth, tx);
        const previous = await tx.organization.findFirst({
          where: { settings: { path: ['commercial', 'requestId'], equals: body.requestId } },
        });
        if (previous) {
          if (jsonObject(jsonObject(previous.settings).commercial).requestHash !== hash)
            throw new ConflictException('Onboarding request ID already used');
          return {
            company: { id: previous.id, name: previous.name },
            invitation: null,
            invoice: await tx.subscriptionInvoice.findUnique({
              where: { requestId: body.requestId },
            }),
          };
        }
        if (await tx.organization.findUnique({ where: { slug: body.slug } }))
          throw new ConflictException('Company slug is already in use');
        await tx.numberSequence.create({
          data: {
            organizationId: settings.organizationId,
            key: `company-onboarding:${body.requestId}`,
          },
        });
        const plan = await tx.subscriptionPlan.findUnique({ where: { id: body.planId } });
        if (!plan?.isActive || !parseEntitlements(plan.entitlements))
          throw new BadRequestException('Select a configured active plan');
        const company = await tx.organization.create({
          data: {
            name: body.name.trim(),
            slug: body.slug,
            defaultCurrency: plan.currency,
            timezone: body.timezone,
            status: 'ACTIVE',
            settings: {
              business: { industry: body.industry, language: body.language, format: 'A4' },
              commercial: { managed: true, requestId: body.requestId, requestHash: hash },
            },
          },
        });
        for (const definition of MODULE_DEFINITIONS.filter(
          (m) => !['platform', 'portal'].includes(m.key),
        )) {
          const module = await tx.module.upsert({
            where: { key: definition.key },
            create: {
              key: definition.key,
              name: definition.name,
              description: definition.description,
            },
            update: {},
          });
          await tx.organizationModule.create({
            data: {
              organizationId: company.id,
              moduleId: module.id,
              enabled: [
                'core',
                'crm',
                'sales',
                'finance',
                'documents',
                'projects',
                'inventory',
                'procurement',
                'hr',
                'reports',
                'production',
              ].includes(module.key),
            },
          });
        }
        await ensureCompanyRoles(tx, company.id);
        const role = await tx.role.findFirstOrThrow({
          where: { organizationId: company.id, systemKey: 'company_owner' },
        });
        await tx.subscription.create({
          data: {
            organizationId: company.id,
            planId: plan.id,
            periodMonths: body.periodMonths,
            agreement: {
              planName: plan.name,
              entitlements: plan.entitlements,
              amount: '0',
              currency: plan.currency,
              periodMonths: body.periodMonths,
            },
            basePrice: '0',
            effectivePrice: '0',
            currency: plan.currency,
            status: body.draft ? 'DRAFT' : 'AWAITING_PAYMENT',
          },
        });
        const invitation = await tx.invitation.create({
          data: {
            organizationId: company.id,
            email,
            roleId: role.id,
            invitedBy: req.auth.userId,
            billingOnboarding: true,
            tokenHash: createHash('sha256').update(rawToken).digest('hex'),
            expiresAt: new Date(Date.now() + 7 * 86400000),
          },
        });
        const invoice = body.draft
          ? null
          : await this.billing.invoiceTx(tx, req.auth, {
              organizationId: company.id,
              planId: plan.id,
              periodMonths: body.periodMonths,
              requestId: body.requestId,
              graceDays: commercialPolicy(settings.commercial).graceDays,
              reason: 'Initial subscription assigned by GHT during controlled onboarding',
            });
        await this.billing.audit(
          tx,
          req.auth,
          'CUSTOMER_COMPANY_REGISTERED',
          'organization',
          company.id,
          { administratorEmail: email, industry: body.industry, planId: plan.id },
        );
        return { company: { id: company.id, name: company.name }, invitation, invoice };
      }),
    );
    if (result.invitation) {
      await this.sendInvitation(result.invitation.id, email, result.company.name, rawToken);
      return { company: result.company, invoice: result.invoice, invitationDelivered: true };
    }
    return { company: result.company, invoice: result.invoice, replay: true };
  }

  @RequirePermissions('platform.organizations.create')
  @Post(':id/invitations')
  async invite(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: InviteDto,
    @Req() req: AuthenticatedRequest,
  ) {
    if (config().mail.driver !== 'smtp')
      throw new ServiceUnavailableException('SMTP must be configured');
    const token = randomBytes(32).toString('base64url'),
      email = body.email.trim().toLowerCase();
    const result = await serializable(this.db, async (tx) => {
      await this.billing.control(req.auth, tx);
      const company = await tx.organization.findUnique({ where: { id } });
      if (!company || !jsonObject(jsonObject(company.settings).commercial).managed)
        throw new NotFoundException('Managed company not found');
      if (
        await tx.organizationUser.count({
          where: { organizationId: id, isOwner: true, status: 'ACTIVE' },
        })
      )
        throw new BadRequestException('The company already has an active administrator');
      const role = await tx.role.findFirstOrThrow({
        where: { organizationId: id, systemKey: 'company_owner' },
      });
      await tx.invitation.updateMany({
        where: { organizationId: id, billingOnboarding: true, acceptedAt: null, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      const invitation = await tx.invitation.create({
        data: {
          organizationId: id,
          email,
          roleId: role.id,
          invitedBy: req.auth.userId,
          billingOnboarding: true,
          tokenHash: createHash('sha256').update(token).digest('hex'),
          expiresAt: new Date(Date.now() + 7 * 86400000),
        },
      });
      await this.billing.audit(tx, req.auth, 'COMPANY_ADMINISTRATOR_INVITED', 'organization', id, {
        email,
      });
      return { invitation, company };
    });
    await this.sendInvitation(result.invitation.id, email, result.company.name, token);
    return { id: result.invitation.id, delivered: true };
  }
  private async sendInvitation(id: string, email: string, company: string, token: string) {
    try {
      await this.mail.send({
        to: email,
        subject: `Activez ${company} sur Operix · Activate your workspace`,
        category: 'invitation',
        ...actionMail({
          heading: `Activez l’espace ${company}`,
          intro:
            'Global High Tech a créé l’espace de travail de votre entreprise. Choisissez votre mot de passe d’administrateur pour commencer.',
          action: 'Activer mon compte',
          url: `${config().appUrl}/#/accept-invite?token=${token}`,
          footer: 'Cette invitation expire dans sept jours et ne peut être utilisée qu’une fois.',
          en: {
            heading: `Activate ${company}`,
            intro:
              'Global High Tech created your company workspace. Choose your administrator password to get started.',
            action: 'Activate administrator account',
            footer: 'This invitation expires in seven days and can only be used once.',
          },
        }),
      });
    } catch (error) {
      await this.db.invitation.updateMany({
        where: { id, acceptedAt: null },
        data: { revokedAt: new Date() },
      });
      throw error;
    }
  }
  @RequirePermissions('platform.modules.manage')
  @Put(':id/modules/:key')
  module(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('key') key: string,
    @Body() body: ModuleDto,
    @Req() req: AuthenticatedRequest,
  ) {
    if (
      !MODULE_DEFINITIONS.some((m) => m.key === key) ||
      ['core', 'platform', 'portal'].includes(key)
    )
      throw new BadRequestException('This module cannot be changed through company activation');
    return serializable(this.db, async (tx) => {
      await this.billing.control(req.auth, tx);
      const module = await tx.module.findUnique({ where: { key } });
      if (!module) throw new NotFoundException('Module not found');
      const row = await tx.organizationModule.upsert({
        where: { organizationId_moduleId: { organizationId: id, moduleId: module.id } },
        create: { organizationId: id, moduleId: module.id, enabled: body.enabled },
        update: { enabled: body.enabled },
      });
      await this.billing.audit(tx, req.auth, 'COMPANY_MODULE_CHANGED', 'organization', id, {
        key,
        enabled: body.enabled,
        reason: body.reason,
      });
      return row;
    });
  }
}
