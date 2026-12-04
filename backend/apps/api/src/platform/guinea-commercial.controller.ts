import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import {
  IsDateString,
  IsArray,
  ArrayMaxSize,
  ArrayUnique,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { Prisma } from '@operix/database';
import { DatabaseService } from './database.module';
import { SubscriptionBillingService, digest } from './subscription-billing.service';
import { RequirePermissions } from '../security/permissions.decorator';
import { Public, BillingRecovery } from '../security/public.decorator';
import { RateLimit } from '../security/rate-limit';
import type { AuthenticatedRequest } from '../security/request-context';
import { serializable } from './transaction';
import { jsonObject } from '../security/authorization';
import { DecimalInput, money } from '../workflows/decimal';
import { commercialPolicy, GUINEA_PLANS } from './commercial-policy';
import { PLAN_PRESETS, FEATURE_READINESS, parseEntitlements } from './entitlements';

export const LEAD_STAGES = [
  'NEW',
  'CONTACTED',
  'DEMO_SCHEDULED',
  'OFFER_SUBMITTED',
  'NEGOTIATION',
  'CONVERTED',
  'LOST',
];
class PolicyDto {
  @IsBoolean() publicPricingEnabled!: boolean;
  @DecimalInput(2) additionalUserMonthly!: string;
  @DecimalInput(2) additionalBranchMonthly!: string;
  @DecimalInput(2) additionalModuleMonthly!: string;
  @DecimalInput(2) annualDiscountPercent!: string;
  @IsInt() @Min(1) @Max(90) trialDays!: number;
  @IsInt() @Min(0) @Max(90) graceDays!: number;
  @IsArray()
  @ArrayMaxSize(8)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(90, { each: true })
  reminderDays!: number[];
  @IsOptional() @IsString() @MaxLength(254) supportEmail?: string;
  @IsBoolean() emailEnabled!: boolean;
  @IsString() @MinLength(5) @MaxLength(1000) reason!: string;
}
class InquiryDto {
  @IsUUID() requestId!: string;
  @IsIn(['QUOTE', 'DEMO', 'UPGRADE']) kind!: string;
  @IsString() @MinLength(2) @MaxLength(120) company!: string;
  @IsString() @MinLength(2) @MaxLength(120) contact!: string;
  @IsString() @MinLength(7) @MaxLength(40) telephone!: string;
  @IsEmail() @MaxLength(254) email!: string;
  @IsString() @MinLength(2) @MaxLength(80) industry!: string;
  @IsIn(['MICRO', 'SMALL', 'MEDIUM', 'LARGE']) companySize!: string;
  @IsInt() @Min(1) @Max(1000000) employees!: number;
  @IsInt() @Min(1) @Max(10000) establishments!: number;
  @IsIn(['starter', 'professional', 'business', 'enterprise', 'custom']) plan!: string;
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  functionalities!: string[];
  @IsOptional() @IsString() @MaxLength(2000) message?: string;
  @IsIn(['fr', 'en']) language!: string;
  @IsOptional() @IsString() @MaxLength(0) website?: string;
}
class StageDto {
  @IsIn(LEAD_STAGES) stage!: string;
  @IsString() @MinLength(3) @MaxLength(1000) reason!: string;
}
class ExpiryDto {
  @IsUUID() requestId!: string;
  @IsDateString({ strict: true }) endsAt!: string;
  @IsInt() @Min(0) @Max(90) graceDays!: number;
  @IsString() @MinLength(5) @MaxLength(1000) reason!: string;
}
class AgreementCommandDto {
  @IsUUID() requestId!: string;
  @IsString() @MinLength(5) @MaxLength(1000) reason!: string;
}

@Controller('public/commercial')
export class PublicCommercialController {
  constructor(private readonly db: DatabaseService) {}
  @Public()
  @Get('catalog')
  @Header('Cache-Control', 'no-store')
  async catalog() {
    const settings = await this.db.platformBillingSettings.findUnique({ where: { id: 'ght' } });
    // No confidential prices, bank instructions, merchant numbers or settings in the disabled response.
    const defaults = [
      { key: 'starter', name: 'Starter', users: 2, establishments: 1 },
      { key: 'professional', name: 'Professional', users: 5, establishments: 1 },
      { key: 'business', name: 'Business', users: 15, establishments: 3 },
      { key: 'enterprise', name: 'Enterprise', users: null, establishments: null },
    ];
    const limits = await this.db.subscriptionPlan.findMany({
      where: { key: { in: defaults.map((p) => p.key) }, isActive: true, currency: 'GNF' },
      select: { key: true, entitlements: true },
    });
    const plans = defaults.map((p) => {
      const configured = limits.find((r) => r.key === p.key);
      const entitlements = configured ? parseEntitlements(configured.entitlements) : null;
      return entitlements
        ? { ...p, users: entitlements.maxUsers, establishments: entitlements.maxBranches }
        : p;
    });
    if (!settings?.publicPricingEnabled) return { publicPricingEnabled: false, plans };
    const configured = await this.db.subscriptionPlan.findMany({
      where: { key: { in: plans.map((p) => p.key) }, isActive: true, currency: 'GNF' },
      select: { key: true, sixMonthPrice: true, currency: true },
    });
    return {
      publicPricingEnabled: true,
      plans: plans.map((p) => {
        const price = configured.find((r) => r.key === p.key);
        return {
          ...p,
          ...(price
            ? {
                monthlyPrice: price.sixMonthPrice.div(6).toDecimalPlaces(0).toFixed(),
                currency: price.currency,
              }
            : {}),
        };
      }),
    };
  }
  @Public()
  @RateLimit('commercial-inquiry')
  @Post('inquiries')
  async inquiry(@Body() body: InquiryDto) {
    if (body.kind === 'UPGRADE') throw new BadRequestException('Sign in to request an upgrade');
    const settings = await this.db.platformBillingSettings.findUnique({ where: { id: 'ght' } });
    if (!settings) throw new BadRequestException('Commercial inquiries are not configured');
    await recordInquiry(this.db, settings, body);
    return { received: true };
  }
}
async function recordInquiry(
  db: DatabaseService,
  settings: { organizationId: string; updatedBy: string },
  body: InquiryDto,
  customerId?: string,
) {
  return serializable(db, async (tx) => {
    const number = `WEB-${body.requestId}`,
      hash = digest({ ...body, customerId: customerId ?? null });
    const previous = await tx.businessRecord.findUnique({
      where: {
        organizationId_module_number: {
          organizationId: settings.organizationId,
          module: 'leads',
          number,
        },
      },
    });
    if (previous) {
      if (jsonObject(previous.data).requestHash !== hash)
        throw new BadRequestException('Inquiry request ID already used');
      return previous;
    }
    const lead = await tx.businessRecord.create({
      data: {
        organizationId: settings.organizationId,
        module: 'leads',
        type: 'commercial-inquiry',
        number,
        name: body.company,
        status: 'ACTIVE',
        createdBy: settings.updatedBy,
        updatedBy: settings.updatedBy,
        data: {
          ...body,
          stage: 'NEW',
          requestHash: hash,
          customerId: customerId ?? null,
        } as Prisma.InputJsonObject,
      },
    });
    await tx.businessRecord.create({
      data: {
        organizationId: settings.organizationId,
        module: 'notifications',
        type: 'commercial-lead',
        number: `NOTICE-${body.requestId}`,
        name: body.language === 'fr' ? 'Nouvelle demande commerciale' : 'New commercial inquiry',
        status: 'ACTIVE',
        createdBy: settings.updatedBy,
        updatedBy: settings.updatedBy,
        data: { leadId: lead.id, audience: 'ght-commercial', channel: 'in_app' },
      },
    });
    await tx.auditLog.create({
      data: {
        organizationId: settings.organizationId,
        userId: settings.updatedBy,
        action: 'COMMERCIAL_INQUIRY_RECEIVED',
        resource: 'lead',
        resourceId: lead.id,
        metadata: { kind: body.kind, source: customerId ? 'customer' : 'public' },
      },
    });
    return lead;
  });
}
@Controller('platform/launch/commercial')
export class GuineaCommercialController {
  constructor(
    private readonly db: DatabaseService,
    private readonly billing: SubscriptionBillingService,
  ) {}
  @RequirePermissions('platform.billing.configure')
  @Get('policy')
  async policy(@Req() req: AuthenticatedRequest) {
    const settings = await this.billing.control(req.auth);
    return {
      publicPricingEnabled: settings.publicPricingEnabled,
      ...commercialPolicy(settings.commercial),
    };
  }
  @RequirePermissions('platform.billing.configure')
  @Put('policy')
  async configure(@Body() body: PolicyDto, @Req() req: AuthenticatedRequest) {
    if (new Prisma.Decimal(body.annualDiscountPercent).gt(100))
      throw new BadRequestException('Discount cannot exceed 100 percent');
    for (const key of [
      'additionalUserMonthly',
      'additionalBranchMonthly',
      'additionalModuleMonthly',
    ] as const)
      money(body[key], 'GNF');
    if (body.supportEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.supportEmail))
      throw new BadRequestException('Invalid support email');
    return serializable(this.db, async (tx) => {
      const previous = await this.billing.control(req.auth, tx);
      const { reason, publicPricingEnabled, ...commercial } = body;
      await tx.platformBillingSettings.update({
        where: { id: 'ght' },
        data: { publicPricingEnabled, commercial, updatedBy: req.auth.userId },
      });
      await this.billing.audit(
        tx,
        req.auth,
        'COMMERCIAL_POLICY_UPDATED',
        'platform-billing',
        'ght',
        { reason, publicPricingEnabled, previous: previous.commercial, commercial },
      );
      return { saved: true };
    });
  }
  @RequirePermissions('platform.plans.manage')
  @Post('initialize-plans')
  async initialize(@Req() req: AuthenticatedRequest) {
    return serializable(this.db, async (tx) => {
      await this.billing.control(req.auth, tx);
      for (const plan of GUINEA_PLANS)
        await tx.subscriptionPlan.upsert({
          where: { key: plan.key },
          update: {},
          create: {
            ...plan,
            currency: 'GNF',
            entitlements: PLAN_PRESETS[plan.key] as unknown as Prisma.InputJsonObject,
          },
        });
      await this.billing.audit(
        tx,
        req.auth,
        'GUINEA_PLAN_DEFAULTS_INITIALIZED',
        'subscription-plan',
        'defaults',
      );
      return { createdOrPreserved: true };
    });
  }
  @RequirePermissions('platform.organizations.view')
  @Get('leads')
  async leads(@Req() req: AuthenticatedRequest) {
    const settings = await this.billing.control(req.auth);
    return this.db.businessRecord.findMany({
      where: {
        organizationId: settings.organizationId,
        module: 'leads',
        type: 'commercial-inquiry',
      },
      take: 200,
      orderBy: { createdAt: 'desc' },
      select: { id: true, name: true, data: true, createdAt: true },
    });
  }
  @RequirePermissions('platform.organizations.view')
  @Put('leads/:id')
  async stage(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: StageDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return serializable(this.db, async (tx) => {
      const settings = await this.billing.control(req.auth, tx);
      const row = await tx.businessRecord.findFirst({
        where: {
          id,
          organizationId: settings.organizationId,
          module: 'leads',
          type: 'commercial-inquiry',
        },
      });
      if (!row) throw new NotFoundException('Inquiry not found');
      await tx.businessRecord.update({
        where: { id },
        data: { data: { ...jsonObject(row.data), stage: body.stage }, updatedBy: req.auth.userId },
      });
      await this.billing.audit(tx, req.auth, 'COMMERCIAL_LEAD_STAGE_CHANGED', 'lead', id, {
        from: String(jsonObject(row.data).stage),
        to: body.stage,
        reason: body.reason,
      });
      return { saved: true };
    });
  }
  @RequirePermissions('platform.subscriptions.manage')
  @Get('companies/:id/history')
  async history(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    await this.billing.control(req.auth);
    return this.db.subscriptionHistory.findMany({
      where: { organizationId: id },
      take: 200,
      orderBy: { createdAt: 'desc' },
    });
  }
  @RequirePermissions('platform.billing.view')
  @Get('companies/:id/invoices')
  async companyInvoices(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    await this.billing.control(req.auth);
    return this.db.subscriptionInvoice.findMany({
      where: { organizationId: id },
      take: 100,
      orderBy: { issuedAt: 'desc' },
      select: {
        id: true,
        number: true,
        amount: true,
        currency: true,
        status: true,
        issuedAt: true,
      },
    });
  }
  @RequirePermissions('platform.subscriptions.manage')
  @Post('companies/:id/invoices/:invoiceId/void')
  async voidInvoice(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('invoiceId', ParseUUIDPipe) invoiceId: string,
    @Body() body: AgreementCommandDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return serializable(this.db, async (tx) => {
      await this.billing.control(req.auth, tx);
      const invoice = await tx.subscriptionInvoice.findFirst({
        where: { id: invoiceId, organizationId: id },
      });
      if (!invoice) throw new NotFoundException('Subscription invoice not found');
      const prior = await tx.subscriptionHistory.findFirst({
        where: {
          subscriptionId: invoice.subscriptionId,
          details: { path: ['requestId'], equals: body.requestId },
        },
      });
      if (prior) {
        if (
          jsonObject(prior.details).invoiceId !== invoiceId ||
          jsonObject(prior.details).reason !== body.reason
        )
          throw new BadRequestException('Request ID already used');
        return { voided: true };
      }
      if (
        invoice.status !== 'OPEN' ||
        (await tx.subscriptionPayment.count({ where: { invoiceId, status: { not: 'REJECTED' } } }))
      )
        throw new BadRequestException('Only an unpaid invoice without pending funds can be voided');
      await tx.subscriptionInvoice.update({ where: { id: invoiceId }, data: { status: 'VOID' } });
      const subscription = await tx.subscription.findUniqueOrThrow({
        where: { id: invoice.subscriptionId },
      });
      await tx.subscriptionHistory.create({
        data: {
          organizationId: id,
          subscriptionId: subscription.id,
          actorId: req.auth.userId,
          action: 'INVOICE_VOIDED',
          fromStatus: subscription.status,
          toStatus: subscription.status,
          details: { requestId: body.requestId, invoiceId, reason: body.reason },
        },
      });
      await this.billing.audit(
        tx,
        req.auth,
        'SUBSCRIPTION_INVOICE_VOIDED',
        'subscription-invoice',
        invoiceId,
        { reason: body.reason },
      );
      return { voided: true };
    });
  }
  @RequirePermissions('platform.subscriptions.manage')
  @Put('companies/:id/expiration')
  async expiration(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ExpiryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return serializable(this.db, async (tx) => {
      await this.billing.control(req.auth, tx);
      const sub = await tx.subscription.findFirst({
        where: { organizationId: id },
        orderBy: { createdAt: 'desc' },
      });
      if (!sub || !['ACTIVE', 'TRIAL', 'EXPIRING_SOON', 'EXPIRED'].includes(sub.status))
        throw new BadRequestException('An activated subscription is required');
      const hash = digest(body);
      const previous = await tx.subscriptionHistory.findFirst({
        where: { subscriptionId: sub.id, details: { path: ['requestId'], equals: body.requestId } },
      });
      if (previous) {
        if (jsonObject(previous.details).requestHash !== hash)
          throw new BadRequestException('Request ID already used');
        return { saved: true };
      }
      const endsAt = new Date(body.endsAt);
      if (sub.startsAt && endsAt <= sub.startsAt)
        throw new BadRequestException('Expiration must follow activation');
      await tx.subscription.update({
        where: { id: sub.id },
        data: {
          endsAt,
          graceEndsAt: new Date(endsAt.getTime() + body.graceDays * 86400000),
          status: sub.status === 'EXPIRED' ? 'ACTIVE' : sub.status,
        },
      });
      await tx.subscriptionHistory.create({
        data: {
          organizationId: id,
          subscriptionId: sub.id,
          actorId: req.auth.userId,
          action: 'EXPIRY_ADJUSTED',
          fromStatus: sub.status,
          toStatus: sub.status === 'EXPIRED' ? 'ACTIVE' : sub.status,
          details: {
            requestId: body.requestId,
            requestHash: hash,
            endsAt: endsAt.toISOString(),
            graceDays: body.graceDays,
            reason: body.reason,
          },
        },
      });
      await this.billing.audit(
        tx,
        req.auth,
        'SUBSCRIPTION_EXPIRY_ADJUSTED',
        'subscription',
        sub.id,
        { endsAt: endsAt.toISOString(), reason: body.reason },
      );
      return { saved: true };
    });
  }
  @RequirePermissions('platform.entitlements.manage')
  @Get('availability')
  async availability(@Req() req: AuthenticatedRequest) {
    await this.billing.control(req.auth);
    return FEATURE_READINESS;
  }
}
@Controller('billing')
export class UpgradeRequestController {
  constructor(
    private readonly db: DatabaseService,
    private readonly billing: SubscriptionBillingService,
  ) {}
  @BillingRecovery()
  @RequirePermissions('billing.submit')
  @Post('upgrade-requests')
  async upgrade(@Body() body: InquiryDto, @Req() req: AuthenticatedRequest) {
    if (body.kind !== 'UPGRADE') throw new BadRequestException('Upgrade request required');
    const settings = await this.billing.settings();
    await recordInquiry(this.db, settings, body, req.auth.organizationId);
    return { received: true };
  }
}
