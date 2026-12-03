import { Prisma } from '@operix/database';

export function calculateSubscriptionPrice(
  sixMonthPrice: number,
  periodMonths: 1 | 6 | 12 | 24,
  twentyFourMonthDiscount = 10,
  currency = 'USD',
) {
  if (
    !Number.isFinite(sixMonthPrice) ||
    !Number.isFinite(twentyFourMonthDiscount) ||
    sixMonthPrice < 0 ||
    sixMonthPrice > Number.MAX_SAFE_INTEGER / 100 ||
    twentyFourMonthDiscount < 0 ||
    twentyFourMonthDiscount > 100
  )
    throw new RangeError('Invalid subscription pricing');
  const scale = currency === 'GNF' ? 0 : 2;
  if (currency === 'GNF' && new Prisma.Decimal(String(sixMonthPrice)).decimalPlaces() !== 0)
    throw new RangeError('GNF requires whole francs');
  const base = new Prisma.Decimal(String(sixMonthPrice))
    .mul(periodMonths)
    .div(6)
    .toDecimalPlaces(scale, Prisma.Decimal.ROUND_HALF_UP);
  const discountPercent = periodMonths === 24 ? twentyFourMonthDiscount : 0;
  const effective = base
    .mul(new Prisma.Decimal(100).sub(discountPercent))
    .div(100)
    .toDecimalPlaces(scale, Prisma.Decimal.ROUND_HALF_UP);
  if (base.gt(Number.MAX_SAFE_INTEGER / 100))
    throw new RangeError('Subscription price is too large');
  return { basePrice: base.toNumber(), discountPercent, effectivePrice: effective.toNumber() };
}
