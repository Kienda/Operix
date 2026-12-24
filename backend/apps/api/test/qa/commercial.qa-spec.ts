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
  it('cancels an unpaid invoice once, returns its goods and keeps the document', async () => {
    const item = await call(w.a.owner, 'POST', '/inventory/items', {
      code: `CX-${randomUUID().slice(0, 8)}`,
      name: 'Synthetic cement',
      category: 'materials',
      unit: 'kg',
      currency: 'GNF',
      branchId: w.HQ,
      salePrice: '100',
    });
    expect(item.body).toMatchObject({ salePrice: '100' });
    const stock = async () =>
      (
        await db().inventoryItem.findUniqueOrThrow({ where: { id: item.body.id } })
      ).quantity.toString();
    await call(w.a.owner, 'POST', `/inventory/items/${item.body.id}/movements`, {
      type: 'INITIAL',
      quantity: '10',
      idempotencyKey: randomUUID(),
    });
    const sale = body();
    const invoice = await issue({
      ...sale,
      items: [{ ...sale.items[0]!, inventoryItemId: item.body.id }],
    } as never);
    expect(invoice.status, JSON.stringify(invoice.body)).toBe(201);
    expect(await stock()).toBe('7.5');
    const path = `/commercial/invoices/${invoice.body.id}/cancel`;
    const reason = { reason: 'Wrong customer selected' };
    expect((await call(w.a.accountant, 'POST', path, reason)).status).toBe(403);
    expect((await call(w.a.atlasAdmin, 'POST', path, reason)).status).toBe(404);
    expect((await call(w.a.owner, 'POST', path, { reason: 'no' })).status).toBe(400);
    const cancelled = await Promise.all([
      call(w.a.owner, 'POST', path, reason),
      call(w.a.owner, 'POST', path, reason),
    ]);
    expect(cancelled.map((r) => r.status)).toEqual([201, 201]);
    expect(await stock()).toBe('10');
    const doc = await call(w.a.owner, 'GET', `/commercial/invoices/${invoice.body.id}/document`);
    expect(doc.body).toMatchObject({ total: '283', outstanding: '0', status: 'CANCELLED' });
    const payment = await call(w.a.owner, 'POST', '/finance/payments', {
      ...paymentBody(w.r.customerA, w.HQ, 100, [{ invoiceId: invoice.body.id, amount: 100 }]),
      currency: 'GNF',
    });
    expect(payment.status).toBe(400);
  });
  it('refuses to cancel an invoice once a payment is recorded for it', async () => {
    const invoice = await issue();
    const payment = (amount: number) =>
      call(w.a.owner, 'POST', '/finance/payments', {
        ...paymentBody(w.r.customerA, w.HQ, amount, [{ invoiceId: invoice.body.id, amount }]),
        currency: 'GNF',
      });
    expect((await payment(284)).status).toBe(400);
    const first = await payment(200);
    expect(first.status).toBe(201);
    const cancel = await call(w.a.owner, 'POST', `/commercial/invoices/${invoice.body.id}/cancel`, {
      reason: 'Customer changed their mind',
    });
    expect(cancel.status).toBe(400);
    await call(w.a.owner, 'POST', `/finance/payments/${first.body.id}/verify`);
    expect((await payment(84)).status).toBe(400);
    expect((await payment(83)).status).toBe(201);
  });
  it('reports a period from issued invoices and confirmed payments, within the caller scope', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const path = (from: string, to: string) => `/finance/report?from=${from}&to=${to}&currency=GNF`;
    const report = (await call(w.a.owner, 'GET', path(today, today))).body;
    const invoices = await db().invoice.findMany({
      where: {
        organizationId: w.ght.id,
        currency: 'GNF',
        status: { notIn: ['DRAFT', 'CANCELLED'] },
      },
    });
    expect(report.invoices).toBe(invoices.length);
    expect(Number(report.invoiced)).toBe(invoices.reduce((sum, i) => sum + Number(i.total), 0));
    expect(Number(report.subtotal) + Number(report.tax)).toBe(Number(report.invoiced));
    expect(report.products[0]).toMatchObject({ name: 'Synthetic material' });
    expect(report.months).toHaveLength(1);
    expect((await call(w.a.owner, 'GET', path('2026-02-01', '2026-01-01'))).status).toBe(400);
    expect((await call(w.a.owner, 'GET', path('2020-01-01', '2026-01-01'))).status).toBe(400);
    expect((await call(w.a.atlasAdmin, 'GET', path(today, today))).body.invoices).toBe(0);
  });
  it('finds invoices, payments and stock in the search, only inside the caller scope', async () => {
    const invoice = await issue();
    const find = async (actor: World['a'][keyof World['a']], q: string) =>
      (await call(actor, 'GET', `/workspace/search?q=${q}`)).body.data as { id: string }[];
    expect(await find(w.a.owner, invoice.body.number)).toContainEqual(
      expect.objectContaining({ id: invoice.body.id, module: 'invoices' }),
    );
    expect(await find(w.a.owner, 'Synthetic%20cement')).toContainEqual(
      expect.objectContaining({ module: 'inventory' }),
    );
    for (const actor of [w.a.atlasAdmin, w.a.employee])
      expect((await find(actor, invoice.body.number)).map((row) => row.id)).not.toContain(
        invoice.body.id,
      );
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
