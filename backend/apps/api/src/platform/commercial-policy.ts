import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@operix/database';
import { money } from '../workflows/decimal';
import { jsonObject } from '../security/authorization';
import { parseEntitlements, type Entitlements } from './entitlements';

/** Private server configuration. Never import into a frontend/public catalog. */
export const COMMERCIAL_DEFAULTS = {
  additionalUserMonthly: '25000',
  additionalBranchMonthly: '100000',
  additionalModuleMonthly: '50000',
  annualDiscountPercent: '10',
  trialDays: 14,
  graceDays: 0,
  reminderDays: [14, 7, 1],
  supportEmail: '',
  emailEnabled: false,
};
export const GUINEA_PLANS = [
  { key: 'starter', name: 'Starter', sixMonthPrice: '600000' },
  { key: 'professional', name: 'Professional', sixMonthPrice: '1500000' },
  { key: 'business', name: 'Business', sixMonthPrice: '3000000' },
  { key: 'enterprise', name: 'Enterprise', sixMonthPrice: '6000000' },
];
export type AgreementInput = {
  periodMonths: number;
  monthlyPrice?: string;
  discountPercent?: string;
  discountAmount?: string;
  extraUsers?: number;
  extraBranches?: number;
  additionalFeatures?: string[];
  fees?: { description: string; amount: string; recurring: boolean }[];
  promotion?: string;
};
export function commercialPolicy(raw: unknown) {
  return { ...COMMERCIAL_DEFAULTS, ...jsonObject(raw) } as typeof COMMERCIAL_DEFAULTS;
}
export function priceAgreement(
  plan: {
    sixMonthPrice: Prisma.Decimal;
    twentyFourMonthDiscount?: Prisma.Decimal;
    currency: string;
    entitlements: unknown;
  },
  input: AgreementInput,
  rawPolicy: unknown,
) {
  if (!Number.isInteger(input.periodMonths) || input.periodMonths < 1 || input.periodMonths > 120)
    throw new BadRequestException('Invalid billing duration');
  const policy = commercialPolicy(rawPolicy),
    currency = plan.currency,
    scale = currency === 'GNF' ? 0 : 2;
  const base =
    input.monthlyPrice === undefined
      ? plan.sixMonthPrice.div(6)
      : money(input.monthlyPrice, currency, true);
  const features = input.additionalFeatures ?? [],
    extraUsers = input.extraUsers ?? 0,
    extraBranches = input.extraBranches ?? 0;
  if (currency !== 'GNF' && (features.length || extraUsers || extraBranches))
    throw new BadRequestException('Guinea add-on rates require GNF');
  const entitlements = parseEntitlements(plan.entitlements)!;
  if (!entitlements) throw new BadRequestException('Explicit plan entitlements required');
  if (
    new Set(features).size !== features.length ||
    features.some((f) => entitlements.features.includes(f as never))
  )
    throw new BadRequestException('Additional modules must not duplicate included features');
  const assigned: Entitlements = {
    ...entitlements,
    features: [...new Set([...entitlements.features, ...features])] as Entitlements['features'],
    maxUsers: entitlements.maxUsers === null ? null : entitlements.maxUsers + extraUsers,
    maxBranches:
      entitlements.maxBranches === null ? null : entitlements.maxBranches + extraBranches,
  };
  const recurring = base
    .add(money(policy.additionalUserMonthly, currency).mul(extraUsers))
    .add(money(policy.additionalBranchMonthly, currency).mul(extraBranches))
    .add(money(policy.additionalModuleMonthly, currency).mul(features.length));
  let subtotal = recurring.mul(input.periodMonths);
  const fees = (input.fees ?? []).map((f) => ({
    ...f,
    amount: money(f.amount, currency).toFixed(),
  }));
  for (const fee of fees)
    subtotal = subtotal.add(
      new Prisma.Decimal(fee.amount).mul(fee.recurring ? input.periodMonths : 1),
    );
  subtotal = subtotal.toDecimalPlaces(scale, Prisma.Decimal.ROUND_HALF_UP);
  const percent = new Prisma.Decimal(
    input.discountPercent ??
      (input.periodMonths === 12
        ? policy.annualDiscountPercent
        : input.periodMonths === 24
          ? (plan.twentyFourMonthDiscount?.toFixed() ?? '0')
          : '0'),
  );
  if (!percent.isFinite() || percent.lt(0) || percent.gt(100))
    throw new BadRequestException('Invalid percentage discount');
  const discount = subtotal
    .mul(percent)
    .div(100)
    .toDecimalPlaces(scale, Prisma.Decimal.ROUND_HALF_UP)
    .add(money(input.discountAmount ?? '0', currency));
  const amount = money(subtotal.sub(discount).toFixed(), currency, true);
  return {
    amount,
    subtotal,
    discount,
    agreement: {
      rates: {
        additionalUserMonthly: policy.additionalUserMonthly,
        additionalBranchMonthly: policy.additionalBranchMonthly,
        additionalModuleMonthly: policy.additionalModuleMonthly,
      },
      baseEntitlements: entitlements,
      entitlements: assigned,
      monthlyPrice: base.toFixed(),
      recurringMonthly: recurring.toFixed(),
      extraUsers,
      extraBranches,
      additionalFeatures: features,
      fees,
      discountPercent: percent.toFixed(),
      discountAmount: input.discountAmount ?? '0',
      promotion: input.promotion ?? '',
      periodMonths: input.periodMonths,
      amount: amount.toFixed(),
      currency,
    },
  };
}
