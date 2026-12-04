import { describe, it, expect } from 'vitest';
import { Prisma } from '@operix/database';
import { priceAgreement, COMMERCIAL_DEFAULTS } from './commercial-policy';
import { assignedEntitlements, subscriptionReadOnly } from './entitlements';
import { canReceiveBillingNotice } from './subscription-notice';
const plan = {
  sixMonthPrice: new Prisma.Decimal('600000'),
  currency: 'GNF',
  entitlements: { features: ['sales', 'documents'], maxUsers: 2, maxBranches: 1 },
};
describe('Guinea commercial agreement pricing', () => {
  it('applies the configured annual discount and supports quarterly/custom terms', () => {
    expect(
      priceAgreement(
        { ...plan, twentyFourMonthDiscount: new Prisma.Decimal('15') },
        { periodMonths: 24 },
        {},
      ).amount.toFixed(),
    ).toBe('2040000');
    expect(priceAgreement(plan, { periodMonths: 12 }, {}).amount.toFixed()).toBe('1080000');
    expect(priceAgreement(plan, { periodMonths: 3 }, {}).amount.toFixed()).toBe('300000');
    expect(priceAgreement(plan, { periodMonths: 5 }, {}).amount.toFixed()).toBe('500000');
  });
  it('prices purchased capacity, modules and recurring/one-time fees exactly', () => {
    const price = priceAgreement(
      plan,
      {
        periodMonths: 3,
        monthlyPrice: '100000',
        discountPercent: '10',
        discountAmount: '5000',
        extraUsers: 1,
        extraBranches: 1,
        additionalFeatures: ['inventory'],
        fees: [
          { description: 'Setup', amount: '10000', recurring: false },
          { description: 'Training service', amount: '5000', recurring: true },
        ],
      },
      {},
    );
    expect(price.amount.toFixed()).toBe('760000');
    expect(price.agreement.entitlements).toMatchObject({ maxUsers: 3, maxBranches: 2 });
    expect(plan.entitlements.maxUsers).toBe(2);
  });
  it('rejects excessive discounts and invalid duration', () => {
    expect(() => priceAgreement(plan, { periodMonths: 1, discountPercent: '101' }, {})).toThrow();
    expect(() => priceAgreement(plan, { periodMonths: 1, discountAmount: '100001' }, {})).toThrow();
    for (const periodMonths of [0, 1.5, 121])
      expect(() => priceAgreement(plan, { periodMonths }, {})).toThrow();
  });
  it('does not apply Guinea add-on rates to legacy foreign-currency subscriptions', () => {
    expect(() =>
      priceAgreement({ ...plan, currency: 'USD' }, { periodMonths: 1, extraUsers: 1 }, {}),
    ).toThrow();
  });
  it('preserves assigned entitlements when a shared plan changes', () => {
    expect(
      assignedEntitlements({
        agreement: { entitlements: plan.entitlements },
        plan: { entitlements: { features: ['documents'], maxUsers: 1, maxBranches: 1 } },
      }),
    ).toEqual(plan.entitlements);
  });
  it('keeps draft subscriptions read-only and recognizes an active grace window', () => {
    expect(subscriptionReadOnly({ status: 'DRAFT', endsAt: null })).toBe(true);
    expect(
      subscriptionReadOnly({
        status: 'ACTIVE',
        endsAt: new Date(0),
        graceEndsAt: new Date(Date.now() + 86400000),
      }),
    ).toBe(false);
  });
  it('keeps proposed commercial defaults configurable and AI-free', () => {
    expect(COMMERCIAL_DEFAULTS.annualDiscountPercent).toBe('10');
    expect(
      priceAgreement(plan, { periodMonths: 12 }, { annualDiscountPercent: '5' }).amount.toFixed(),
    ).toBe('1140000');
    expect(
      priceAgreement(plan, { periodMonths: 1 }, {}).agreement.entitlements.features.join(','),
    ).not.toMatch(/ai_/);
  });
  it('recognizes billing access through an assigned role for notifications', () => {
    expect(
      canReceiveBillingNotice({
        role: null,
        assignedRoles: [{ role: { permissions: ['billing.view'] } }],
        permissionOverrides: {},
      }),
    ).toBe(true);
    expect(
      canReceiveBillingNotice({ role: null, assignedRoles: [], permissionOverrides: {} }),
    ).toBe(false);
  });
  it('does not notify explicitly denied or expired permission grants', () => {
    expect(
      canReceiveBillingNotice({
        role: { permissions: ['billing.view'] },
        assignedRoles: [],
        permissionOverrides: { 'billing.view': 'deny' },
      }),
    ).toBe(false);
    expect(
      canReceiveBillingNotice({
        role: null,
        assignedRoles: [],
        permissionOverrides: [
          { permission: 'billing.view', effect: 'allow', expiresAt: '2000-01-01T00:00:00Z' },
        ],
      }),
    ).toBe(false);
  });
});
