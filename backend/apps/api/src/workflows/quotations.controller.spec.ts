import { describe, expect, it } from 'vitest';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { priceQuotation, QuotationDto } from './quotations.controller';

describe('quotation validity and pricing', () => {
  const input = {
    customerId: '12345678-1234-4234-8234-123456789abc',
    title: 'Synthetic website project',
    currency: 'GNF',
    taxRate: '0',
    items: [{ description: 'Website', quantity: '1', unitPrice: '8000000' }],
  };

  it.each(['2026-02-29', '2026-02-30', '2026-04-31', '2026-13-01', '2026-11-09T00:00:00Z'])(
    'rejects invalid calendar/date-only validity %s',
    (validUntil) => {
      const errors = validateSync(plainToInstance(QuotationDto, { ...input, validUntil }));
      expect(errors.some((error) => error.property === 'validUntil')).toBe(true);
    },
  );

  it.each([undefined, '2026-11-09', '2028-02-29'])(
    'accepts optional and valid calendar validity %s',
    (validUntil) => {
      expect(validateSync(plainToInstance(QuotationDto, { ...input, validUntil }))).toEqual([]);
    },
  );

  it('prices a synthetic 8,000,000 GNF website without changing business records', () => {
    expect(priceQuotation(input)).toMatchObject({
      subtotal: '8000000',
      tax: '0',
      total: '8000000',
    });
  });

  it('rounds decimal lines and tax exactly in USD', () => {
    expect(
      priceQuotation({
        currency: 'USD',
        taxRate: '7.5',
        items: [{ description: 'Fractional work', quantity: '3', unitPrice: '0.10' }],
      }),
    ).toMatchObject({ subtotal: '0.3', tax: '0.02', total: '0.32' });
  });
});
