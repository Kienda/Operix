import { Prisma } from '@operix/database';

export function calculateSubscriptionPrice(
  sixMonthPrice: number | string,
  periodMonths: number,
  twentyFourMonthDiscount: number | string = 10,
  currency = 'USD',
) {
  if (
    !Number.isInteger(periodMonths) ||
    periodMonths < 1 ||
    periodMonths > 120 ||
    !['USD', 'EUR', 'GNF'].includes(currency) ||
    !/^\d{1,16}(\.\d{1,2})?$/.test(String(sixMonthPrice)) ||
    !/^\d{1,3}(\.\d{1,2})?$/.test(String(twentyFourMonthDiscount)) ||
    new Prisma.Decimal(twentyFourMonthDiscount).gt(100) ||
    (typeof sixMonthPrice === 'number' && sixMonthPrice > Number.MAX_SAFE_INTEGER / 100)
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
  return {
    basePrice: base.toFixed(),
    discountPercent: String(discountPercent),
    effectivePrice: effective.toFixed(),
  };
}
