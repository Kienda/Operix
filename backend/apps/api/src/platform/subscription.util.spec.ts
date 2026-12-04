import { describe, expect, it } from 'vitest';
import { calculateSubscriptionPrice } from './subscription.util';

describe('subscription pricing', () => {
  it('preserves exact cents for string prices beyond safe numeric cent inputs', () => {
    expect(calculateSubscriptionPrice('12345678901234.57', 6, 0).effectivePrice).toBe(
      '12345678901234.57',
    );
  });
  it('supports monthly and annual terms with exact rounding', () => {
    expect(calculateSubscriptionPrice(100, 1).effectivePrice).toBe('16.67');
    expect(calculateSubscriptionPrice(100, 12).effectivePrice).toBe('200');
    expect(calculateSubscriptionPrice(100, 1, 0, 'GNF').effectivePrice).toBe('17');
  });
  it('rejects invalid prices and fractional GNF', () => {
    expect(() => calculateSubscriptionPrice(Infinity, 1)).toThrow();
    expect(() => calculateSubscriptionPrice(0.5, 1, 0, 'GNF')).toThrow();
  });
  it('uses the configured six-month price without a discount', () => {
    expect(calculateSubscriptionPrice(1200, 6, 10)).toEqual({
      basePrice: '1200',
      discountPercent: '0',
      effectivePrice: '1200',
    });
  });
  it('applies the configured discount to four six-month periods', () => {
    expect(calculateSubscriptionPrice(1200, 24, 10)).toEqual({
      basePrice: '4800',
      discountPercent: '10',
      effectivePrice: '4320',
    });
  });
});
