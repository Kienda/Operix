import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
  Res,
} from '@nestjs/common';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  ValidateNested,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { Type } from 'class-transformer';
import type { Response } from 'express';
import { Prisma } from '@operix/database';
import { getSystemRole } from '@operix/permissions';
import { DatabaseService } from './database.module';
import { RequirePermissions } from '../security/permissions.decorator';
import { BillingRecovery } from '../security/public.decorator';
import type { AuthenticatedRequest } from '../security/request-context';
import { jsonObject } from '../security/authorization';
import { serializable } from './transaction';
import {
  effectiveEntitlements,
  FEATURES,
  FEATURE_READINESS,
  assignedEntitlements,
} from './entitlements';
import { validLogo } from '../workflows/document-templates';
import { SubscriptionBillingService } from './subscription-billing.service';
import { DecimalInput, money } from '../workflows/decimal';
import { commercialPolicy } from './commercial-policy';

class SettingsDto {
  @IsObject() issuer!: Record<string, unknown>;
  @IsObject() instructions!: Record<string, unknown>;
  @IsString() @MinLength(5) @MaxLength(1000) reason!: string;
}
class AgreementFeeDto {
  @IsString() @MinLength(2) @MaxLength(160) description!: string;
  @DecimalInput(2) amount!: string;
  @IsBoolean() recurring!: boolean;
}
export class SubscriptionQuoteDto {
  @IsUUID() organizationId!: string;
  @IsUUID() planId!: string;
  @IsUUID() requestId!: string;
  @IsInt() @Min(1) @Max(120) periodMonths!: number;
  @IsOptional() @DecimalInput(2) discountAmount?: string;
  @IsOptional() @DecimalInput(2, true) monthlyPrice?: string;
  @IsOptional() @DecimalInput(2) discountPercent?: string;
  @IsOptional() @IsInt() @Min(0) @Max(10000) extraUsers?: number;
  @IsOptional() @IsInt() @Min(0) @Max(1000) extraBranches?: number;
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(11)
  @ArrayUnique()
  @IsIn(FEATURES, { each: true })
  additionalFeatures?: string[];
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => AgreementFeeDto)
  fees?: AgreementFeeDto[];
  @IsOptional() @IsString() @MaxLength(200) promotion?: string;
  @IsString() @MinLength(5) @MaxLength(1000) reason!: string;
  @IsInt() @Min(0) @Max(90) graceDays!: number;
}
class PaymentDto {
  @IsUUID() requestId!: string;
  @IsIn(['ORANGE_MONEY', 'BANK', 'CASH']) method!: 'ORANGE_MONEY' | 'BANK' | 'CASH';
  @IsString() @MinLength(2) @MaxLength(120) reference!: string;
  @DecimalInput(2, true) amount!: string;
}
class DecisionDto {
  @IsIn(['VERIFY', 'REJECT']) action!: 'VERIFY' | 'REJECT';
  @IsString() @MinLength(5) @MaxLength(1000) reason!: string;
  @IsOptional() @IsString() @MinLength(3) @MaxLength(120) remittanceReference?: string;
}
class AgentDto {
  @IsUUID() userId!: string;
  @IsBoolean() active!: boolean;
}
class OverrideDto {
  @IsUUID() requestId!: string;
  @IsIn(FEATURES) feature!: (typeof FEATURES)[number];
  @IsBoolean() enabled!: boolean;
  @IsString() @MinLength(5) @MaxLength(1000) reason!: string;
  @IsDateString({ strict: true }) startsAt!: string;
  @IsDateString({ strict: true }) expiresAt!: string;
  @IsOptional() @IsObject() configuration?: Record<string, unknown>;
}
class ReleaseDto {
  @IsBoolean() enabled!: boolean;
  @IsString() @MinLength(5) @MaxLength(1000) reason!: string;
}
class LifecycleDto {
  @IsUUID() requestId!: string;
  @IsIn(['SUSPEND', 'CANCEL', 'RESUME', 'TRIAL']) action!:
    'SUSPEND' | 'CANCEL' | 'RESUME' | 'TRIAL';
  @IsString() @MinLength(5) @MaxLength(1000) reason!: string;
  @IsOptional() @IsInt() @Min(1) @Max(90) trialDays?: number;
}

function futureConfiguration(value: Record<string, unknown> = {}) {
  const allowed = new Set([
    'dailyCredits',
    'monthlyCredits',
    'employeeLimit',
    'model',
    'monthlyBudget',
    'currency',
  ]);
  for (const [key, val] of Object.entries(value)) {
    if (!allowed.has(key)) throw new BadRequestException('Unknown future AI configuration field');
    if (
      ['dailyCredits', 'monthlyCredits', 'employeeLimit'].includes(key) &&
      !(typeof val === 'number' && Number.isSafeInteger(val) && val >= 0)
    )
      throw new BadRequestException('AI limits must be nonnegative integers');
    if (key === 'model' && !(typeof val === 'string' && val.length <= 100))
      throw new BadRequestException('Invalid model selection');
    if (key === 'currency' && !['GNF', 'USD', 'EUR'].includes(String(val)))
      throw new BadRequestException('Invalid budget currency');
  }
  if (value.monthlyBudget !== undefined)
    money(value.monthlyBudget, String(value.currency ?? 'USD'));
  return value as Prisma.InputJsonObject;
}
function sendEvidence(res: Response, id: string, data: { bytes: Buffer; mimeType: string }) {
  const extension =
    data.mimeType === 'application/pdf' ? 'pdf' : data.mimeType === 'image/png' ? 'png' : 'jpg';
  res
    .set({
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': `attachment; filename="evidence-${id}.${extension}"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    })
    .send(data.bytes);
}

@Controller('platform/launch')
export class LaunchBillingController {
  constructor(
    private readonly db: DatabaseService,
    private readonly billing: SubscriptionBillingService,
  ) {}

  @RequirePermissions('platform.billing.configure')
  @Get('settings')
  async settings(@Req() req: AuthenticatedRequest) {
    const row = await this.db.platformBillingSettings.findUnique({ where: { id: 'ght' } });
    if (row) await this.billing.control(req.auth);
    return {
      settings: row,
      evidenceConfigured:
        Buffer.from(process.env.OPERIX_PAYMENT_EVIDENCE_KEY ?? '', 'base64').length === 32,
    };
  }
  @RequirePermissions('platform.billing.configure')
  @Put('settings')
  configure(@Body() body: SettingsDto, @Req() req: AuthenticatedRequest) {
    const issuerFields = new Set([
      'company',
      'address',
      'phone',
      'email',
      'nif',
      'rccm',
      'color',
      'terms',
      'paymentInstructions',
      'logo',
    ]);
    if (typeof body.issuer.company !== 'string' || body.issuer.company.trim().length < 2)
      throw new BadRequestException('Official issuer company name is required');
    if (
      Object.entries(body.issuer).some(
        ([k, v]) =>
          !issuerFields.has(k) ||
          typeof v !== 'string' ||
          (k === 'logo' ? v !== '' && !validLogo(v) : v.length > 2000),
      )
    )
      throw new BadRequestException('Invalid issuer branding');
    if (body.issuer.color && !/^#[0-9a-f]{6}$/i.test(String(body.issuer.color)))
      throw new BadRequestException('Invalid brand color');
    if (
      Object.entries(body.instructions).some(
        ([k, v]) =>
          !['orangeMoney', 'bank', 'cash'].includes(k) || typeof v !== 'string' || v.length > 3000,
      )
    )
      throw new BadRequestException('Invalid official payment instructions');
    return serializable(this.db, async (tx) => {
      const previous = await tx.platformBillingSettings.findUnique({ where: { id: 'ght' } });
      if (previous) await this.billing.control(req.auth, tx);
      const settings = await tx.platformBillingSettings.upsert({
        where: { id: 'ght' },
        create: {
          id: 'ght',
          organizationId: req.auth.organizationId,
          issuer: body.issuer as Prisma.InputJsonObject,
          instructions: body.instructions as Prisma.InputJsonObject,
          updatedBy: req.auth.userId,
        },
        update: {
          issuer: body.issuer as Prisma.InputJsonObject,
          instructions: body.instructions as Prisma.InputJsonObject,
          updatedBy: req.auth.userId,
        },
      });
      await this.billing.audit(tx, req.auth, 'GHT_BILLING_CONFIGURED', 'platform-billing', 'ght', {
        reason: body.reason,
      });
      return settings;
    });
  }
  @RequirePermissions('platform.subscriptions.manage')
  @Post('invoices')
  invoice(@Body() body: SubscriptionQuoteDto, @Req() req: AuthenticatedRequest) {
    return this.billing.invoice(req.auth, body);
  }
  @RequirePermissions('platform.organizations.create')
  @Get('plan-catalog')
  async catalog(@Req() req: AuthenticatedRequest) {
    await this.billing.control(req.auth);
    return this.db.subscriptionPlan.findMany({
      where: { isActive: true },
      orderBy: { name: 'asc' },
    });
  }
  @RequirePermissions('platform.billing.view')
  @Get('invoices/:id/document')
  async invoiceDocument(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    await this.billing.control(req.auth);
    const row = await this.db.subscriptionInvoice.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Subscription invoice not found');
    const ledger = await this.db.subscriptionPayment.aggregate({
      where: { invoiceId: id, status: 'VERIFIED' },
      _sum: { amount: true },
    });
    return {
      ...jsonObject(row.snapshot),
      paid: (ledger._sum.amount ?? new Prisma.Decimal(0)).toFixed(),
      outstanding: row.amount.sub(ledger._sum.amount ?? 0).toFixed(),
    };
  }
  @RequirePermissions('platform.billing.view')
  @Get('payments/:id/receipt')
  async paymentReceipt(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    await this.billing.control(req.auth);
    const row = await this.db.subscriptionPayment.findUnique({ where: { id } });
    if (!row || (!row.receiptSnapshot && !row.collectionSnapshot))
      throw new NotFoundException('Receipt not available');
    return row.receiptSnapshot ?? row.collectionSnapshot;
  }
  @RequirePermissions('platform.feature_flags.manage')
  @Get('features')
  async releases(@Req() req: AuthenticatedRequest) {
    await this.billing.control(req.auth);
    return {
      readiness: FEATURE_READINESS,
      releases: await this.db.platformFeatureRelease.findMany(),
    };
  }

  @RequirePermissions('platform.billing.view')
  @Get('invoices')
  async invoices(@Req() req: AuthenticatedRequest) {
    await this.billing.control(req.auth);
    return this.db.subscriptionInvoice.findMany({
      take: 200,
      orderBy: { issuedAt: 'desc' },
      include: { organization: { select: { name: true } } },
    });
  }
  @RequirePermissions('platform.billing.view')
  @Get('payments')
  async payments(@Req() req: AuthenticatedRequest) {
    await this.billing.control(req.auth);
    const rows = await this.db.subscriptionPayment.findMany({
      take: 200,
      orderBy: { createdAt: 'desc' },
      include: {
        evidence: { select: { id: true, mimeType: true, size: true } },
        organization: { select: { name: true } },
      },
    });
    return rows.map((r) => ({
      ...this.billing.publicPayment(r),
      evidence: r.evidence,
      company: r.organization.name,
    }));
  }
  @RequirePermissions('platform.billing.verify')
  @Post('payments/:id/decision')
  decide(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: DecisionDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.billing.decide(req.auth, id, body.action, body.reason, body.remittanceReference);
  }
  @RequirePermissions('platform.billing.view')
  @Get('evidence/:id')
  async evidence(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthenticatedRequest,
    @Res() res: Response,
  ) {
    sendEvidence(res, id, await this.billing.evidence(req.auth, id, true));
  }

  @RequirePermissions('platform.admins.manage')
  @Get('agents')
  async agents(@Req() req: AuthenticatedRequest) {
    await this.billing.control(req.auth);
    const members = await this.db.organizationUser.findMany({
      where: { organizationId: req.auth.organizationId, status: 'ACTIVE' },
      select: { user: { select: { id: true, email: true, firstName: true, lastName: true } } },
    });
    return {
      members: members.map((m) => m.user),
      agents: await this.db.collectionAgent.findMany({
        where: { organizationId: req.auth.organizationId },
      }),
    };
  }
  @RequirePermissions('platform.admins.manage')
  @Put('agents')
  agent(@Body() body: AgentDto, @Req() req: AuthenticatedRequest) {
    return serializable(this.db, async (tx) => {
      await this.billing.control(req.auth, tx);
      const member = await tx.organizationUser.findUnique({
        where: {
          organizationId_userId: { organizationId: req.auth.organizationId, userId: body.userId },
        },
      });
      if (!member || member.status !== 'ACTIVE')
        throw new BadRequestException('Agent must be an active GHT member');
      const definition = getSystemRole('platform_collector')!;
      const role = await tx.role.upsert({
        where: {
          organizationId_name: { organizationId: req.auth.organizationId, name: definition.name },
        },
        create: {
          organizationId: req.auth.organizationId,
          name: definition.name,
          systemKey: definition.key,
          permissions: definition.permissions,
          dataScope: definition.dataScope,
          isSystem: true,
        },
        update: {},
      });
      if (body.active)
        await tx.membershipRole.upsert({
          where: { membershipId_roleId: { membershipId: member.id, roleId: role.id } },
          create: {
            organizationId: req.auth.organizationId,
            membershipId: member.id,
            roleId: role.id,
          },
          update: {},
        });
      else
        await tx.membershipRole.deleteMany({
          where: {
            organizationId: req.auth.organizationId,
            membershipId: member.id,
            roleId: role.id,
          },
        });
      const agent = await tx.collectionAgent.upsert({
        where: { userId: body.userId },
        create: { ...body, organizationId: req.auth.organizationId, registeredBy: req.auth.userId },
        update: { active: body.active },
      });
      await this.billing.audit(
        tx,
        req.auth,
        'COLLECTION_AGENT_UPDATED',
        'collection-agent',
        body.userId,
        { active: body.active },
      );
      return agent;
    });
  }
  @RequirePermissions('platform.collections.record')
  @Get('collection-invoices')
  async collectionInvoices(@Req() req: AuthenticatedRequest) {
    await this.billing.control(req.auth);
    if (
      !(await this.db.collectionAgent.findFirst({
        where: { userId: req.auth.userId, active: true },
      }))
    )
      throw new BadRequestException('Active agent registration required');
    return this.db.subscriptionInvoice.findMany({
      where: { status: 'OPEN' },
      take: 200,
      orderBy: { issuedAt: 'desc' },
      select: {
        id: true,
        number: true,
        amount: true,
        currency: true,
        organization: { select: { name: true } },
      },
    });
  }
  @RequirePermissions('platform.collections.record')
  @Post('collection-invoices/:id/payments')
  collect(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: PaymentDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.billing.payment(req.auth, id, body, true);
  }
  @RequirePermissions('platform.collections.view_own')
  @Get('collections')
  async collections(@Req() req: AuthenticatedRequest) {
    await this.billing.control(req.auth);
    const rows = await this.db.subscriptionPayment.findMany({
      where: { collectorId: req.auth.userId },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return rows.map((r) => this.billing.publicPayment(r));
  }
  @RequirePermissions('platform.collections.view_own')
  @Get('collections/:id/receipt')
  async collectionReceipt(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    await this.billing.control(req.auth);
    const row = await this.db.subscriptionPayment.findFirst({
      where: { id, collectorId: req.auth.userId },
    });
    if (!row?.collectionSnapshot) throw new NotFoundException('Collection receipt not found');
    return row.collectionSnapshot;
  }
  @RequirePermissions('platform.billing.view')
  @Get('revenue')
  async revenue(@Req() req: AuthenticatedRequest) {
    await this.billing.control(req.auth);
    const [verified, cashAwaitingRemittance, invoiced] = await this.db.$transaction(
      [
        this.db.subscriptionPayment.groupBy({
          by: ['currency', 'method'],
          orderBy: { currency: 'asc' },
          where: { status: 'VERIFIED' },
          _sum: { amount: true },
          _count: true,
        }),
        this.db.subscriptionPayment.groupBy({
          by: ['currency', 'collectorId'],
          orderBy: { currency: 'asc' },
          where: { method: 'CASH', status: 'PENDING' },
          _sum: { amount: true },
          _count: true,
        }),
        this.db.subscriptionInvoice.groupBy({
          by: ['currency', 'status'],
          where: { status: { not: 'VOID' } },
          orderBy: { currency: 'asc' },
          _sum: { amount: true },
          _count: true,
        }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    return { verified, cashAwaitingRemittance, invoiced, generatedAt: new Date().toISOString() };
  }
  @RequirePermissions('platform.entitlements.manage')
  @Get('companies/:id/features')
  async features(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    await this.billing.control(req.auth);
    const subscription = await this.db.subscription.findFirst({
      where: { organizationId: id },
      include: { plan: true },
      orderBy: { createdAt: 'desc' },
    });
    return {
      readiness: FEATURE_READINESS,
      effective: await effectiveEntitlements(this.db, id, assignedEntitlements(subscription)),
      overrides: await this.db.companyFeatureOverride.findMany({
        where: { organizationId: id },
        orderBy: { createdAt: 'desc' },
        take: 200,
      }),
    };
  }
  @RequirePermissions('platform.entitlements.manage')
  @Post('companies/:id/features')
  override(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: OverrideDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const startsAt = new Date(body.startsAt),
      expiresAt = new Date(body.expiresAt);
    if (expiresAt <= startsAt || expiresAt <= new Date())
      throw new BadRequestException('Override must have a future expiry after its effective date');
    const configuration = futureConfiguration(body.configuration);
    return this.billing.retryUnique(() =>
      serializable(this.db, async (tx) => {
        await this.billing.control(req.auth, tx);
        const existing = await tx.companyFeatureOverride.findUnique({
          where: { requestId: body.requestId },
        });
        if (existing) {
          if (
            existing.organizationId !== id ||
            existing.feature !== body.feature ||
            existing.enabled !== body.enabled ||
            existing.reason !== body.reason ||
            existing.startsAt.getTime() !== startsAt.getTime() ||
            existing.expiresAt.getTime() !== expiresAt.getTime() ||
            JSON.stringify(existing.configuration) !== JSON.stringify(configuration)
          )
            throw new BadRequestException('Override request ID already used');
          return existing;
        }
        const row = await tx.companyFeatureOverride.create({
          data: {
            organizationId: id,
            requestId: body.requestId,
            feature: body.feature,
            enabled: body.enabled,
            configuration,
            reason: body.reason,
            startsAt,
            expiresAt,
            createdBy: req.auth.userId,
          },
        });
        await this.billing.audit(
          tx,
          req.auth,
          'COMPANY_FEATURE_OVERRIDE_CREATED',
          'company-feature-override',
          row.id,
          { companyId: id, feature: body.feature, reason: body.reason },
        );
        return row;
      }),
    );
  }
  @RequirePermissions('platform.entitlements.manage')
  @Post('overrides/:id/revoke')
  revoke(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ReleaseDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return serializable(this.db, async (tx) => {
      await this.billing.control(req.auth, tx);
      const row = await tx.companyFeatureOverride.findUnique({ where: { id } });
      if (!row) throw new NotFoundException('Override not found');
      if (row.revokedAt) return row;
      const revoked = await tx.companyFeatureOverride.update({
        where: { id },
        data: { revokedAt: new Date(), revokedBy: req.auth.userId },
      });
      await this.billing.audit(
        tx,
        req.auth,
        'COMPANY_FEATURE_OVERRIDE_REVOKED',
        'company-feature-override',
        id,
        { reason: body.reason },
      );
      return revoked;
    });
  }
  @RequirePermissions('platform.feature_flags.manage')
  @Put('features/:key')
  release(@Param('key') key: string, @Body() body: ReleaseDto, @Req() req: AuthenticatedRequest) {
    if (!FEATURES.includes(key as (typeof FEATURES)[number]))
      throw new BadRequestException('Unknown feature');
    if (
      body.enabled &&
      (!FEATURE_READINESS[key as (typeof FEATURES)[number]].implemented ||
        !FEATURE_READINESS[key as (typeof FEATURES)[number]].tested)
    )
      throw new BadRequestException(
        'Feature is not implemented and tested; global release is unavailable',
      );
    return serializable(this.db, async (tx) => {
      await this.billing.control(req.auth, tx);
      const row = await tx.platformFeatureRelease.upsert({
        where: { key },
        create: { key, ...body, updatedBy: req.auth.userId },
        update: { ...body, updatedBy: req.auth.userId },
      });
      await this.billing.audit(
        tx,
        req.auth,
        'PLATFORM_FEATURE_RELEASE_CHANGED',
        'platform-feature',
        key,
        { reason: body.reason, enabled: body.enabled },
      );
      return row;
    });
  }
  @RequirePermissions('platform.subscriptions.manage')
  @Post('subscriptions/:id/lifecycle')
  lifecycle(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: LifecycleDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return serializable(this.db, async (tx) => {
      const settings = await this.billing.control(req.auth, tx);
      const configuredTrialDays = body.trialDays ?? commercialPolicy(settings.commercial).trialDays;
      const sub = await tx.subscription.findUnique({ where: { id } });
      if (!sub) throw new NotFoundException('Subscription not found');
      const replay = await tx.subscriptionHistory.findFirst({
        where: { subscriptionId: id, details: { path: ['requestId'], equals: body.requestId } },
      });
      if (replay) {
        if (
          jsonObject(replay.details).action !== body.action ||
          jsonObject(replay.details).reason !== body.reason ||
          jsonObject(replay.details).trialDays !== (body.trialDays ?? null)
        )
          throw new BadRequestException('Lifecycle request ID already used');
        return sub;
      }
      let status: typeof sub.status;
      let endsAt = sub.endsAt;
      if (body.action === 'TRIAL') {
        if (
          !configuredTrialDays ||
          sub.startsAt ||
          (await tx.subscriptionHistory.count({
            where: { organizationId: sub.organizationId, action: 'TRIAL_GRANTED' },
          }))
        )
          throw new BadRequestException('A trial is only available once before activation');
        status = 'TRIAL';
        endsAt = new Date(Date.now() + configuredTrialDays * 86400000);
      } else if (body.action === 'SUSPEND') status = 'SUSPENDED';
      else if (body.action === 'CANCEL') status = 'CANCELLED';
      else {
        if (sub.status !== 'SUSPENDED' || !sub.endsAt || sub.endsAt <= new Date())
          throw new BadRequestException('Only an unexpired suspended subscription can be resumed');
        status = 'ACTIVE';
      }
      const updated = await tx.subscription.update({
        where: { id },
        data: {
          status,
          endsAt,
          ...(body.action === 'TRIAL' ? { startsAt: new Date(), graceEndsAt: endsAt } : {}),
        },
      });
      await tx.subscriptionHistory.create({
        data: {
          organizationId: sub.organizationId,
          subscriptionId: id,
          actorId: req.auth.userId,
          action: body.action === 'TRIAL' ? 'TRIAL_GRANTED' : body.action,
          fromStatus: sub.status,
          toStatus: status,
          details: {
            requestId: body.requestId,
            action: body.action,
            reason: body.reason,
            trialDays: body.trialDays ?? null,
            appliedTrialDays: body.action === 'TRIAL' ? configuredTrialDays : null,
          },
        },
      });
      await this.billing.audit(tx, req.auth, 'SUBSCRIPTION_LIFECYCLE_CHANGED', 'subscription', id, {
        action: body.action,
        reason: body.reason,
      });
      return updated;
    });
  }
  @RequirePermissions('platform.billing.view')
  @Get('audit')
  async audit(@Req() req: AuthenticatedRequest) {
    await this.billing.control(req.auth);
    return this.db.auditLog.findMany({
      where: { organizationId: req.auth.organizationId },
      take: 200,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        userId: true,
        action: true,
        resource: true,
        resourceId: true,
        metadata: true,
        createdAt: true,
      },
    });
  }
}

@Controller('billing')
export class CustomerBillingController {
  constructor(
    private readonly db: DatabaseService,
    private readonly billing: SubscriptionBillingService,
  ) {}
  @RequirePermissions('billing.view')
  @Get()
  async overview(@Req() req: AuthenticatedRequest) {
    const settings = await this.billing.settings();
    const subscription = await this.db.subscription.findFirst({
      where: { organizationId: req.auth.organizationId },
      select: {
        id: true,
        status: true,
        startsAt: true,
        endsAt: true,
        graceEndsAt: true,
        currency: true,
        agreement: true,
        plan: { select: { name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    const invoices = await this.db.subscriptionInvoice.findMany({
      where: { organizationId: req.auth.organizationId },
      select: {
        id: true,
        number: true,
        amount: true,
        currency: true,
        status: true,
        issuedAt: true,
        periodMonths: true,
      },
      take: 200,
      orderBy: { issuedAt: 'desc' },
    });
    const payments = await this.db.subscriptionPayment.findMany({
      where: { organizationId: req.auth.organizationId },
      take: 200,
      orderBy: { createdAt: 'desc' },
      include: { evidence: { select: { id: true, mimeType: true, size: true } } },
    });
    const [users, establishments, balances, options, history, fullSubscription] = await Promise.all(
      [
        this.db.organizationUser.count({
          where: { organizationId: req.auth.organizationId, status: 'ACTIVE' },
        }),
        this.db.branch.count({
          where: { organizationId: req.auth.organizationId, isActive: true },
        }),
        this.db.$transaction(
          [
            this.db.subscriptionInvoice.groupBy({
              by: ['currency'],
              orderBy: { currency: 'asc' },
              where: { organizationId: req.auth.organizationId, status: 'OPEN' },
              _sum: { amount: true },
            }),
            this.db.subscriptionPayment.groupBy({
              by: ['currency'],
              orderBy: { currency: 'asc' },
              where: {
                organizationId: req.auth.organizationId,
                status: 'VERIFIED',
                invoice: { status: 'OPEN' },
              },
              _sum: { amount: true },
            }),
          ],
          { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
        ),
        this.db.subscriptionPlan.findMany({
          where: {
            isActive: true,
            key: { in: ['starter', 'professional', 'business', 'enterprise'] },
          },
          select: { id: true, key: true, name: true },
        }),
        this.db.subscriptionHistory.findMany({
          where: { organizationId: req.auth.organizationId },
          take: 100,
          orderBy: { createdAt: 'desc' },
          select: { action: true, toStatus: true, createdAt: true },
        }),
        this.db.subscription.findFirst({
          where: { organizationId: req.auth.organizationId },
          orderBy: { createdAt: 'desc' },
          include: { plan: true },
        }),
      ],
    );
    const outstandingByCurrency = balances[0].map((row) => ({
      currency: row.currency,
      amount: (row._sum?.amount ?? new Prisma.Decimal(0))
        .sub(balances[1].find((p) => p.currency === row.currency)?._sum?.amount ?? 0)
        .toFixed(),
    }));
    const enabled = await effectiveEntitlements(
      this.db,
      req.auth.organizationId,
      assignedEntitlements(fullSubscription),
    );
    const policy = commercialPolicy(settings.commercial);
    let lifecycle: string = subscription?.status ?? 'DRAFT';
    if (
      subscription &&
      ['ACTIVE', 'TRIAL', 'EXPIRING_SOON'].includes(subscription.status) &&
      subscription.endsAt
    ) {
      const remaining = subscription.endsAt.getTime() - Date.now();
      if (remaining <= 0)
        lifecycle =
          (subscription.graceEndsAt ?? subscription.endsAt).getTime() > Date.now()
            ? 'GRACE_PERIOD'
            : 'EXPIRED';
      else if (remaining <= 14 * 86400000) lifecycle = 'EXPIRING';
    }
    return {
      issuer: settings.issuer,
      instructions: settings.instructions,
      subscription,
      usage: { users, establishments },
      entitlements: enabled,
      lifecycle,
      outstanding:
        outstandingByCurrency.find((row) => row.currency === subscription?.currency)?.amount ?? '0',
      outstandingByCurrency,
      upgradeOptions: options,
      history,
      supportEmail: policy.supportEmail,
      invoices,
      payments: payments.map((p) => ({ ...this.billing.publicPayment(p), evidence: p.evidence })),
      upcomingExpiry:
        !!subscription?.endsAt && subscription.endsAt.getTime() - Date.now() <= 14 * 86400000,
      aiAvailable: false,
    };
  }
  @BillingRecovery()
  @RequirePermissions('billing.submit')
  @Post('invoices/:id/payments')
  submit(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: PaymentDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.billing.payment(req.auth, id, body);
  }
  @BillingRecovery()
  @RequirePermissions('billing.submit')
  @Post('payments/:id/evidence')
  upload(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    return this.billing.storeEvidence(
      req.auth,
      id,
      req.body as Buffer,
      String(req.headers['content-type'] ?? '').split(';')[0],
    );
  }
  @RequirePermissions('billing.view')
  @Get('evidence/:id')
  async evidence(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthenticatedRequest,
    @Res() res: Response,
  ) {
    sendEvidence(res, id, await this.billing.evidence(req.auth, id));
  }
  @RequirePermissions('billing.view')
  @Get('invoices/:id/document')
  async document(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    const row = await this.db.subscriptionInvoice.findFirst({
      where: { id, organizationId: req.auth.organizationId },
    });
    if (!row) throw new NotFoundException('Subscription invoice not found');
    const total = await this.db.subscriptionPayment.aggregate({
      where: { invoiceId: id, status: 'VERIFIED' },
      _sum: { amount: true },
    });
    return {
      ...jsonObject(row.snapshot),
      paid: (total._sum.amount ?? new Prisma.Decimal(0)).toFixed(),
      outstanding: row.amount.sub(total._sum.amount ?? 0).toFixed(),
    };
  }
  @RequirePermissions('billing.view')
  @Get('payments/:id/receipt')
  async receipt(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    const row = await this.db.subscriptionPayment.findFirst({
      where: { id, organizationId: req.auth.organizationId },
    });
    if (!row || (!row.receiptSnapshot && !row.collectionSnapshot))
      throw new NotFoundException('Receipt not yet available');
    return row.receiptSnapshot ?? row.collectionSnapshot;
  }
}
