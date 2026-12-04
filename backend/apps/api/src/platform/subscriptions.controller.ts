import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import {
  IsInt,
  IsIn,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { DatabaseService } from './database.module';
import { RequirePermissions } from '../security/permissions.decorator';
import type { AuthenticatedRequest } from '../security/request-context';
import { calculateSubscriptionPrice } from './subscription.util';
import { parseEntitlements, PLAN_PRESETS } from './entitlements';
import { money, DecimalInput } from '../workflows/decimal';

class PlanDto {
  @IsObject() entitlements!: Record<string, unknown>;
  @IsString() key!: string;
  @IsString() name!: string;
  @IsOptional() @IsString() description?: string;
  @IsIn(['USD', 'EUR', 'GNF']) currency!: string;
  @IsOptional() @DecimalInput(2) sixMonthPrice?: string | number;
  @IsOptional() @DecimalInput(2) monthlyPrice?: string;
  @IsOptional() @IsNumber() @Min(0) @Max(100) twentyFourMonthDiscount?: number;
}
class SubscriptionDto {
  @IsUUID() organizationId!: string;
  @IsUUID() planId!: string;
  @IsInt() @Min(1) @Max(120) periodMonths!: number;
  @IsOptional() @IsString() paymentMethod?: string;
  @IsOptional() @IsString() paymentReference?: string;
  @IsOptional() @IsNumber() @Min(0) amountReceived?: number;
  @IsOptional() @IsString() paymentNotes?: string;
}
class TransitionDto {
  @IsIn(['ACTIVATE', 'EXTEND', 'SUSPEND', 'REACTIVATE', 'CANCEL']) action!: string;
  @IsOptional() @IsNumber() @IsIn([1, 6, 12, 24]) periodMonths?: 1 | 6 | 12 | 24;
  @IsOptional() @IsString() reason?: string;
  @IsOptional() @IsString() paymentMethod?: string;
  @IsOptional() @IsString() paymentReference?: string;
  @IsOptional() @IsNumber() @Min(0) amountReceived?: number;
}

@Controller('platform')
export class SubscriptionsController {
  constructor(private readonly db: DatabaseService) {}

  private async control(req: AuthenticatedRequest) {
    const settings = await this.db.platformBillingSettings.findUnique({ where: { id: 'ght' } });
    if (settings && settings.organizationId !== req.auth.organizationId)
      throw new ForbiddenException('GHT platform membership required');
  }

  @RequirePermissions('platform.plans.manage')
  @Get('plan-presets')
  async presets(@Req() req: AuthenticatedRequest) {
    await this.control(req);
    return PLAN_PRESETS;
  }

  @RequirePermissions('platform.plans.manage')
  @Get('plans')
  async plans(@Req() req: AuthenticatedRequest) {
    await this.control(req);
    const plans = await this.db.subscriptionPlan.findMany({ orderBy: { name: 'asc' } });
    return plans.map((p) => ({
      ...p,
      monthlyPrice: p.sixMonthPrice
        .div(6)
        .toDecimalPlaces(p.currency === 'GNF' ? 0 : 2)
        .toFixed(),
    }));
  }

  @RequirePermissions('platform.plans.manage')
  @Post('plans')
  async plan(@Body() body: PlanDto, @Req() req: AuthenticatedRequest) {
    await this.control(req);
    const { monthlyPrice, ...fields } = body;
    const price =
      monthlyPrice === undefined
        ? money(body.sixMonthPrice, body.currency)
        : money(monthlyPrice, body.currency).mul(6);
    const entitlements = parseEntitlements(body.entitlements)!;
    return this.db.$transaction(async (tx) => {
      const row = await tx.subscriptionPlan.upsert({
        where: { key: body.key },
        update: { ...fields, sixMonthPrice: price, entitlements },
        create: {
          ...fields,
          sixMonthPrice: price,
          entitlements,
          twentyFourMonthDiscount: body.twentyFourMonthDiscount ?? 10,
        },
      });
      await tx.auditLog.create({
        data: {
          organizationId: req.auth.organizationId,
          userId: req.auth.userId,
          action: 'SUBSCRIPTION_PLAN_CONFIGURED',
          resource: 'subscription-plan',
          resourceId: row.id,
          after: {
            key: row.key,
            entitlements,
            sixMonthPrice: row.sixMonthPrice.toFixed(),
            currency: row.currency,
          },
        },
      });
      return row;
    });
  }

  @RequirePermissions('platform.subscriptions.manage')
  @Get('subscriptions')
  async subscriptions(@Req() req: AuthenticatedRequest) {
    await this.control(req);
    return this.db.subscription.findMany({
      include: { organization: true, plan: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  @RequirePermissions('platform.subscriptions.manage')
  @Post('subscriptions')
  async create(@Body() body: SubscriptionDto, @Req() req: AuthenticatedRequest) {
    await this.control(req);
    if (body.amountReceived !== undefined || body.paymentMethod || body.paymentReference)
      throw new BadRequestException('Record subscription funds against a GHT subscription invoice');
    const plan = await this.db.subscriptionPlan.findUniqueOrThrow({ where: { id: body.planId } });
    if (!plan.isActive || !parseEntitlements(plan.entitlements))
      throw new BadRequestException('An active, explicitly configured plan is required');
    if (body.amountReceived != null) money(body.amountReceived, plan.currency);
    const {
      basePrice,
      discountPercent: discount,
      effectivePrice,
    } = calculateSubscriptionPrice(
      plan.sixMonthPrice.toFixed(),
      body.periodMonths,
      plan.twentyFourMonthDiscount.toFixed(),
      plan.currency,
    );
    return this.db.$transaction(async (tx) => {
      const subscription = await tx.subscription.create({
        data: {
          ...body,
          agreement: {
            source: 'legacy-assignment',
            planName: plan.name,
            entitlements: plan.entitlements,
            amount: effectivePrice,
            currency: plan.currency,
            periodMonths: body.periodMonths,
          },
          basePrice,
          discountPercent: discount,
          effectivePrice,
          currency: plan.currency,
          status: body.amountReceived ? 'PENDING_VERIFICATION' : 'AWAITING_PAYMENT',
        },
      });
      await tx.subscriptionHistory.create({
        data: {
          organizationId: body.organizationId,
          subscriptionId: subscription.id,
          actorId: req.auth.userId,
          action: 'CREATED',
          toStatus: subscription.status,
          details: { periodMonths: body.periodMonths, effectivePrice },
        },
      });
      await tx.auditLog.create({
        data: {
          organizationId: body.organizationId,
          userId: req.auth.userId,
          action: 'subscription.created',
          resource: 'subscription',
          resourceId: subscription.id,
          after: subscription,
        },
      });
      return subscription;
    });
  }

  @RequirePermissions('platform.subscriptions.manage')
  @Patch('subscriptions/:id')
  async transition(
    @Param('id') id: string,
    @Body() body: TransitionDto,
    @Req() req: AuthenticatedRequest,
  ) {
    await this.control(req);
    if (['ACTIVATE', 'EXTEND', 'REACTIVATE'].includes(body.action))
      throw new BadRequestException(
        'Paid activation and renewal require independently verified subscription invoice payments',
      );
    const current = await this.db.subscription.findUniqueOrThrow({
      where: { id },
      include: { plan: true },
    });
    if (body.amountReceived != null) money(body.amountReceived, current.currency);
    const now = new Date();
    let status = current.status;
    let startsAt = current.startsAt;
    let endsAt = current.endsAt;
    if (body.action === 'ACTIVATE' || body.action === 'REACTIVATE') {
      status = 'ACTIVE';
      startsAt ??= now;
      const months = body.periodMonths ?? current.periodMonths;
      endsAt = new Date(body.action === 'REACTIVATE' || !endsAt ? now : endsAt);
      endsAt.setUTCMonth(endsAt.getUTCMonth() + months);
    } else if (body.action === 'EXTEND') {
      if (!endsAt) throw new BadRequestException('Activate the subscription before extending it');
      endsAt = new Date(endsAt);
      endsAt.setUTCMonth(endsAt.getUTCMonth() + (body.periodMonths ?? current.periodMonths));
      status = 'ACTIVE';
    } else if (body.action === 'SUSPEND') status = 'SUSPENDED';
    else if (body.action === 'CANCEL') status = 'CANCELLED';
    const graceEndsAt = endsAt ? new Date(endsAt.getTime() + 14 * 86400000) : current.graceEndsAt;
    return this.db.$transaction(async (tx) => {
      const updated = await tx.subscription.update({
        where: { id },
        data: {
          status,
          startsAt,
          endsAt,
          graceEndsAt,
          paymentMethod: body.paymentMethod ?? current.paymentMethod,
          paymentReference: body.paymentReference ?? current.paymentReference,
          amountReceived: body.amountReceived ?? current.amountReceived,
          approvedBy: ['ACTIVATE', 'EXTEND', 'REACTIVATE'].includes(body.action)
            ? req.auth.userId
            : current.approvedBy,
          approvedAt: ['ACTIVATE', 'EXTEND', 'REACTIVATE'].includes(body.action)
            ? now
            : current.approvedAt,
        },
      });
      const details = { reason: body.reason, endsAt, paymentReference: body.paymentReference };
      await tx.subscriptionHistory.create({
        data: {
          organizationId: current.organizationId,
          subscriptionId: id,
          actorId: req.auth.userId,
          action: body.action,
          fromStatus: current.status,
          toStatus: status,
          details,
        },
      });
      await tx.auditLog.create({
        data: {
          organizationId: current.organizationId,
          userId: req.auth.userId,
          action: `subscription.${body.action.toLowerCase()}`,
          resource: 'subscription',
          resourceId: id,
          before: current,
          after: updated,
          metadata: details,
        },
      });
      return updated;
    });
  }

  @RequirePermissions('platform.subscriptions.manage')
  @Get('subscriptions/:id/history')
  history(@Param('id') id: string) {
    return this.db.subscriptionHistory.findMany({
      where: { subscriptionId: id },
      orderBy: { createdAt: 'desc' },
    });
  }
}
