import { beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { buildWorld, call, db, paymentBody, type World } from './harness';
let w: World;
const body = () => ({
  requestId: randomUUID(),
  customerId: w.r.customerA,
  branchId: w.HQ,
  currency: 'GNF',
  taxRate: '18',
  kind: 'invoice',
  items: [
    {
      description: 'Synthetic material',
      unit: 'kg',
      quantity: '2.5',
      unitPrice: '100',
      discount: '10',
    },
  ],
});
const issue = (b = body()) => call(w.a.owner, 'POST', '/commercial/invoices', b);
beforeAll(async () => {
  w = await buildWorld();
});
describe('Commercial documents over HTTP and PostgreSQL', () => {
  it('issues an exact server-priced immutable invoice and rejects unknown totals', async () => {
    const result = await issue();
    expect(result.status).toBe(201);
    const doc = await call(w.a.owner, 'GET', `/commercial/invoices/${result.body.id}/document`);
    expect(doc.status).toBe(200);
    expect(doc.body).toMatchObject({ total: '283', tax: '43', outstanding: '283', version: 1 });
    await expect(
      db().invoice.update({ where: { id: result.body.id }, data: { total: '1' } }),
    ).rejects.toThrow();
    await expect(db().invoice.delete({ where: { id: result.body.id } })).rejects.toThrow();
    expect((await issue({ ...body(), total: '1' } as never)).status).toBe(400);
  });
  it('retries concurrent identical commands once and refuses conflicting reuse', async () => {
    const b = body(),
      results = await Promise.all(Array.from({ length: 4 }, () => issue(b)));
    expect(results.map((r) => r.status)).toEqual([201, 201, 201, 201]);
    expect(new Set(results.map((r) => r.body.id)).size).toBe(1);
    expect(
      await db().invoice.count({
        where: { organizationId: w.ght.id, data: { path: ['requestId'], equals: b.requestId } },
      }),
    ).toBe(1);
    expect((await issue({ ...b, taxRate: '0' })).status).toBe(409);
  });
  it('denies anonymous, unauthorized, cross-tenant and cross-branch document access', async () => {
    const invoice = await issue();
    const path = `/commercial/invoices/${invoice.body.id}/document`;
    expect((await call(null, 'GET', path)).status).toBe(401);
    expect((await call(w.a.employee, 'GET', path)).status).toBe(403);
    expect((await call(w.a.atlasAdmin, 'GET', path)).status).toBe(404);
    expect((await issue({ ...body(), customerId: w.r.atlasCustomer })).status).toBe(400);
    expect((await issue({ ...body(), branchId: w.GN })).status).toBe(400);
  });
  it('blank printing creates no invoice, payment or sequence', async () => {
    const before = await Promise.all([
      db().invoice.count(),
      db().payment.count(),
      db().numberSequence.count(),
    ]);
    for (const kind of [
      'invoice',
      'payment_receipt',
      'cash_disbursement',
      'shipping_invoice',
      'school_receipt',
    ])
      expect(
        (await call(w.a.owner, 'GET', `/commercial/stationery?kind=${kind}&language=fr&format=A5`))
          .body.blank,
      ).toBe(true);
    expect(
      await Promise.all([db().invoice.count(), db().payment.count(), db().numberSequence.count()]),
    ).toEqual(before);
  });
  it('partial payment requires confirmation, freezes a receipt and updates the ledger', async () => {
    const invoice = await issue();
    const b = {
      ...paymentBody(w.r.customerA, w.HQ, 100, [{ invoiceId: invoice.body.id, amount: 100 }]),
      currency: 'GNF',
    };
    const payment = await call(w.a.owner, 'POST', '/finance/payments', b);
    expect(payment.status).toBe(201);
    const receiptPath = `/finance/payments/${payment.body.id}/receipt`;
    expect((await call(w.a.owner, 'GET', receiptPath)).status).toBe(404);
    expect(
      (await call(w.a.owner, 'POST', `/finance/payments/${payment.body.id}/verify`)).status,
    ).toBe(201);
    const receipt = await call(w.a.owner, 'GET', receiptPath);
    expect(receipt.body.document.total).toBe('100');
    const snapshot = receipt.body.document;
    await expect(
      db().payment.update({ where: { id: payment.body.id }, data: { amount: '50' } }),
    ).rejects.toThrow();
    await expect(
      db().payment.update({ where: { id: payment.body.id }, data: { data: {} } }),
    ).rejects.toThrow();
    await db().organization.update({
      where: { id: w.ght.id },
      data: { name: 'Renamed synthetic company' },
    });
    expect((await call(w.a.owner, 'GET', receiptPath)).body.document).toEqual(snapshot);
    const doc = await call(w.a.owner, 'GET', `/commercial/invoices/${invoice.body.id}/document`);
    expect(doc.body).toMatchObject({ paid: '100', outstanding: '183' });
  });
  it('converts only accepted quotations and reuses the same invoice on replay', async () => {
    const quotation = await call(w.a.owner, 'POST', '/quotations', {
      customerId: w.r.customerA,
      branchId: w.HQ,
      title: 'Synthetic quotation',
      currency: 'GNF',
      taxRate: '0',
      items: [{ description: 'Synthetic service', quantity: '1', unitPrice: '400' }],
    });
    expect(quotation.status).toBe(201);
    const path = `/commercial/quotations/${quotation.body.id}/invoice`;
    expect((await call(w.a.owner, 'POST', path, {})).status).toBe(404);
    expect(
      (await call(w.a.owner, 'POST', `/quotations/${quotation.body.id}/send`, {})).status,
    ).toBe(201);
    expect(
      (await call(w.a.owner, 'POST', `/quotations/${quotation.body.id}/accept`, {})).status,
    ).toBe(201);
    const converted = await call(w.a.owner, 'POST', path, {});
    expect(converted.status).toBe(201);
    expect((await call(w.a.owner, 'POST', path, {})).body.id).toBe(converted.body.id);
  });
  it('enforces plan features and expiry on direct requests without deleting history', async () => {
    const invoice = await issue();
    const plan = await db().subscriptionPlan.create({
      data: {
        key: `test-${randomUUID()}`,
        name: 'Synthetic',
        sixMonthPrice: '0',
        entitlements: { features: ['documents'], maxUsers: 100, maxBranches: 10 },
      },
    });
    const sub = await db().subscription.create({
      data: {
        organizationId: w.ght.id,
        planId: plan.id,
        periodMonths: 1,
        currency: 'GNF',
        basePrice: '0',
        effectivePrice: '0',
        status: 'ACTIVE',
      },
    });
    expect((await issue()).status).toBe(403);
    await db().subscriptionPlan.update({
      where: { id: plan.id },
      data: { entitlements: { features: ['documents', 'sales'], maxUsers: 100, maxBranches: 10 } },
    });
    await db().subscription.update({ where: { id: sub.id }, data: { status: 'EXPIRED' } });
    expect((await issue()).status).toBe(403);
    expect(
      (await call(w.a.owner, 'GET', `/commercial/invoices/${invoice.body.id}/document`)).status,
    ).toBe(200);
    expect(await db().invoice.count({ where: { organizationId: w.ght.id } })).toBeGreaterThan(0);
    await db().subscription.update({ where: { id: sub.id }, data: { status: 'ACTIVE' } });
    await db().subscriptionPlan.update({
      where: { id: plan.id },
      data: { entitlements: { features: ['documents', 'sales'], maxUsers: 1, maxBranches: 2 } },
    });
    expect(
      (
        await call(w.a.owner, 'POST', '/organization/branches', {
          code: 'LIMIT',
          name: 'Blocked synthetic branch',
          country: 'GN',
          currency: 'GNF',
          timezone: 'Africa/Conakry',
        })
      ).status,
    ).toBe(403);
    const member = await db().organizationUser.findFirstOrThrow({
      where: { organizationId: w.ght.id, userId: w.a.employee.userId },
    });
    expect(
      (await call(w.a.owner, 'POST', `/organization/users/${member.id}/suspend`, {})).status,
    ).toBe(201);
    expect(
      (await call(w.a.owner, 'POST', `/organization/users/${member.id}/reactivate`, {})).status,
    ).toBe(403);
  });
});
