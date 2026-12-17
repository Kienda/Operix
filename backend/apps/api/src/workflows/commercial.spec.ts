import { describe, expect, it } from 'vitest';
import { priceSale } from './commercial.controller';
import { template, documentBrand, validDesign } from './document-templates';
import {
  entitledPermissions,
  parseEntitlements,
  PLAN_PRESETS,
  subscriptionReadOnly,
} from '../platform/entitlements';

const sale = (currency = 'GNF') => ({
  currency,
  taxRate: '18',
  items: [{ description: 'Cement', quantity: '2.5', unit: 'kg', unitPrice: '100', discount: '10' }],
});
describe('Commercial calculations and document contracts', () => {
  it('calculates weight, fixed discount and GNF tax exactly', () =>
    expect(priceSale(sale())).toMatchObject({ subtotal: '240', tax: '43', total: '283' }));
  it('uses explicit half-up rounding for fractional whole francs', () =>
    expect(
      priceSale({
        ...sale(),
        taxRate: '0',
        items: [{ ...sale().items[0], quantity: '0.015', discount: '0' }],
      }).total,
    ).toBe('2'));
  it('preserves cent precision', () => expect(priceSale(sale('USD')).tax).toBe('43.2'));
  it.each(['0', '-1', '1.00001', 'Infinity'])('rejects invalid quantity %s', (quantity) =>
    expect(() => priceSale({ ...sale(), items: [{ ...sale().items[0], quantity }] })).toThrow(),
  );
  it('rejects fractional GNF input and excessive discounts', () => {
    expect(() =>
      priceSale({ ...sale(), items: [{ ...sale().items[0], unitPrice: '0.5' }] }),
    ).toThrow();
    expect(() =>
      priceSale({ ...sale(), items: [{ ...sale().items[0], discount: '251' }] }),
    ).toThrow();
  });
  it('rejects excessive tax and zero totals', () => {
    expect(() => priceSale({ ...sale(), taxRate: '101' })).toThrow();
    expect(() =>
      priceSale({ ...sale(), items: [{ ...sale().items[0], unitPrice: '0', discount: '0' }] }),
    ).toThrow();
  });
  it('only accepts registered structured templates', () => {
    expect(template('invoice', 'fr', 'A4')).toMatchObject({ title: 'Facture', version: 1 });
    expect(() => template('<script>', 'fr', 'A4')).toThrow();
    expect(() => template('invoice', 'es', 'A4')).toThrow();
  });
  it('projects branding fields without executable markup or extra settings', () => {
    const brand = documentBrand({
      name: 'Synthetic',
      settings: {
        secret: 'hidden',
        business: { branding: { color: 'url(evil)', terms: '<script>literal text</script>' } },
      },
    });
    expect(brand.color).toBe('#07354a');
    expect(brand).not.toHaveProperty('secret');
    expect(brand).not.toHaveProperty('design');
  });
  it('accepts only known design choices, and drops a stored design that is not valid', () => {
    const design = {
      style: 'cadre',
      accent: '#d4a017',
      receiptFormat: 'receipt',
      amountInWords: true,
      fields: ['Site', 'Surface'],
      photos: ['data:image/jpeg;base64,/9j/4AAQSkZJRg=='],
      message: 'Merci',
    };
    expect(validDesign(design)).toBe(true);
    for (const bad of [
      { style: 'x" onload="' },
      { accent: 'url(evil)' },
      { receiptFormat: 'A0' },
      { amountInWords: 'yes' },
      { fields: ['a', 'b', 'c', 'd'] },
      { fields: [' '] },
      { photos: ['data:image/svg+xml;base64,PHN2Zz4='] },
      { photos: ['https://tracker.example/p.jpg'] },
      { photos: [`data:image/jpeg;base64,/9j/${'A'.repeat(40000)}`] },
      { message: 'x'.repeat(161) },
      { unknown: 'field' },
      [],
      null,
    ])
      expect(validDesign(bad)).toBe(false);
    const stored = (value: unknown) =>
      documentBrand({
        name: 'Synthetic',
        settings: { business: { branding: { design: value } } },
      });
    expect(stored(design)).toHaveProperty('design.style', 'cadre');
    expect(stored({ style: 'unknown' })).not.toHaveProperty('design');
  });
});
describe('Entitlement policy', () => {
  it('separates subscription features from roles', () =>
    expect(
      entitledPermissions(
        ['invoices.create', 'inventory.view', 'platform.plans.manage'],
        PLAN_PRESETS.starter,
      ),
    ).toEqual(['invoices.create', 'platform.plans.manage']));
  it('validates unknown features and quotas', () => {
    expect(() =>
      parseEntitlements({ features: ['unknown'], maxUsers: 1, maxBranches: 1 }),
    ).toThrow();
    expect(() => parseEntitlements({ features: [], maxUsers: -1, maxBranches: 1 })).toThrow();
    expect(() => parseEntitlements({ features: [] })).toThrow();
  });
  it('restricts pending subscriptions and respects the configured grace deadline', () => {
    const now = new Date('2026-12-02T00:00:00Z');
    expect(subscriptionReadOnly({ status: 'PENDING_VERIFICATION', endsAt: null }, now)).toBe(true);
    expect(
      subscriptionReadOnly(
        { status: 'ACTIVE', endsAt: new Date('2026-12-01'), graceEndsAt: new Date('2026-12-03') },
        now,
      ),
    ).toBe(false);
    expect(subscriptionReadOnly({ status: 'TRIAL', endsAt: new Date('2026-12-01') }, now)).toBe(
      true,
    );
    expect(subscriptionReadOnly({ status: 'CANCELLED', endsAt: new Date('2027-01-01') }, now)).toBe(
      true,
    );
  });
});
