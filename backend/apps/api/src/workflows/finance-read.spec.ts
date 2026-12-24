import { describe, expect, it, vi } from 'vitest';
import { Prisma } from '@operix/database';
import { FinanceController } from './finance.controller';

describe('scoped finance reads and verified receipts', () => {
  const request = {
    auth: {
      organizationId: 'tenant-a',
      userId: 'user-a',
      dataScope: 'branch',
      branchIds: ['branch-a'],
    },
  } as never;
  it('restricts list and direct-ID reads to the tenant and branch', async () => {
    const findMany = vi.fn().mockResolvedValue([]),
      findFirst = vi.fn().mockResolvedValue(null);
    const controller = new FinanceController({ invoice: { findMany, findFirst } } as never);
    await controller.listInvoices(request);
    expect(findMany.mock.calls[0][0].where).toEqual({
      organizationId: 'tenant-a',
      branchId: { in: ['branch-a'] },
    });
    await expect(controller.getInvoice('foreign-id', request)).rejects.toThrow('not found');
    expect(findFirst.mock.calls[0][0].where.AND[0]).toEqual(findMany.mock.calls[0][0].where);
    expect(findMany.mock.calls[0][0].select).not.toHaveProperty('data');
  });
  it('keeps the tenant scope as the first condition of every filter and never widens it', async () => {
    const findMany = vi.fn().mockResolvedValue([]),
      count = vi.fn().mockResolvedValue(0);
    const db = { invoice: { findMany, count }, payment: { findMany, count } };
    const controller = new FinanceController(db as never);
    const scope = { organizationId: 'tenant-a', branchId: { in: ['branch-a'] } };
    await controller.listInvoices(request, { page: 2, limit: 10, status: 'OVERDUE', search: 'x' });
    await controller.listPayments(request, { page: 1, status: 'PENDING_VERIFICATION' });
    for (const [args] of findMany.mock.calls) expect(args.where.AND[0]).toEqual(scope);
    for (const [args] of count.mock.calls) expect(args.where.AND[0]).toEqual(scope);
    expect(findMany.mock.calls[0][0]).toMatchObject({ take: 10, skip: 10 });
    expect(findMany.mock.calls[1][0].select).not.toHaveProperty('proofUrl');
    expect(findMany.mock.calls[1][0].select).not.toHaveProperty('verifiedBy');
  });
  it('marks an unpaid invoice overdue only after its due day has passed', async () => {
    const day = (offset: number) =>
      new Date(
        `${new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10)}T00:00:00Z`,
      );
    const row = (dueAt: Date | null, status = 'ISSUED') => ({
      total: new Prisma.Decimal(10),
      paid: new Prisma.Decimal(4),
      dueAt,
      status,
      customer: { name: 'Client' },
    });
    const rows = [row(day(-1)), row(day(0)), row(null), row(day(-9), 'PAID')];
    const controller = new FinanceController({
      invoice: { findMany: vi.fn().mockResolvedValue(rows) },
    } as never);
    const list = (await controller.listInvoices(request)) as Array<Record<string, unknown>>;
    expect(list.map((invoice) => invoice.overdue)).toEqual([true, false, false, false]);
    expect(list[0]).toMatchObject({ customerName: 'Client', outstanding: '6' });
  });
  it('reports each currency separately and only counts verified money as collected', async () => {
    const invoice = {
      groupBy: vi.fn().mockResolvedValue([
        {
          currency: 'GNF',
          _sum: { total: new Prisma.Decimal(100), paid: new Prisma.Decimal(40) },
          _count: { _all: 1 },
        },
        {
          currency: 'USD',
          _sum: { total: new Prisma.Decimal(7), paid: null },
          _count: { _all: 2 },
        },
      ]),
    };
    const payment = {
      groupBy: vi.fn().mockResolvedValue([]),
      count: vi.fn().mockResolvedValue(3),
    };
    const result = await new FinanceController({ invoice, payment } as never).overview(request);
    expect(result.pendingPayments).toBe(3);
    expect(result.currencies.map((c) => c.currency)).toEqual(['GNF', 'USD']);
    expect(result.currencies[0]).toMatchObject({
      outstanding: '240',
      overdue: '180',
      openInvoices: 4,
      overdueInvoices: 3,
    });
    expect(result.currencies[1]!.months).toHaveLength(6);
    for (const [args] of payment.groupBy.mock.calls)
      expect(args.where.AND[1].status).toBe('VERIFIED');
    for (const [args] of [...invoice.groupBy.mock.calls, ...payment.groupBy.mock.calls])
      expect(args.where.AND[0]).toEqual({
        organizationId: 'tenant-a',
        branchId: { in: ['branch-a'] },
      });
  });
  it('reports a period without drafts, cancelled invoices or unconfirmed money', async () => {
    const at = new Date('2026-03-31T23:00:00Z');
    const invoice = {
      findMany: vi.fn().mockResolvedValue([
        {
          id: 'i1',
          createdAt: at,
          subtotal: new Prisma.Decimal(100),
          tax: new Prisma.Decimal(18),
          total: new Prisma.Decimal(118),
          customerId: 'c1',
          customer: { name: 'Client' },
        },
      ]),
    };
    const payment = {
      findMany: vi
        .fn()
        .mockResolvedValue([{ receivedAt: at, amount: new Prisma.Decimal(50), method: 'Cash' }]),
    };
    const db = { invoice, payment, $queryRaw: vi.fn().mockResolvedValue([]) };
    const controller = new FinanceController(db as never);
    const query = { from: '2026-02-10', to: '2026-03-31', currency: 'GNF' };
    const report = await controller.report(request, query);
    expect(report).toMatchObject({ invoiced: '118', tax: '18', collected: '50', invoices: 1 });
    expect(report.months.map((m) => m.month)).toEqual(['2026-02', '2026-03']);
    expect(report.months[1]).toMatchObject({ invoiced: '118', collected: '50' });
    expect(invoice.findMany.mock.calls[0][0].where.AND[1].status).toEqual({
      notIn: ['DRAFT', 'CANCELLED'],
    });
    expect(payment.findMany.mock.calls[0][0].where.AND[1].status).toBe('VERIFIED');
    for (const [args] of [...invoice.findMany.mock.calls, ...payment.findMany.mock.calls])
      expect(args.where.AND[0]).toEqual({
        organizationId: 'tenant-a',
        branchId: { in: ['branch-a'] },
      });
    await expect(controller.report(request, { ...query, from: '2026-04-01' })).rejects.toThrow(
      'must end after',
    );
  });
  it('cannot produce a receipt for an invisible or unverified payment', async () => {
    const findFirst = vi.fn().mockResolvedValue(null);
    await expect(
      new FinanceController({ payment: { findFirst } } as never).receipt('payment', request),
    ).rejects.toThrow('Verified payment not found');
    expect(findFirst.mock.calls[0][0].where.AND[1]).toEqual({ id: 'payment', status: 'VERIFIED' });
  });
  it('produces a stable numbered receipt without internal verification identities', async () => {
    const row = {
      id: 'payment',
      number: 'PAY-1',
      customerId: 'customer',
      amount: '10',
      currency: 'USD',
      verifiedAt: new Date(),
      verifiedBy: 'internal-id',
      proofUrl: 'private-proof',
      allocations: [],
    };
    const controller = new FinanceController({
      payment: { findFirst: vi.fn().mockResolvedValue(row) },
    } as never);
    const first = await controller.receipt('payment', request);
    expect(first).toEqual(await controller.receipt('payment', request));
    expect(first.number).toBe('RCT-PAY-1');
    expect(first).not.toHaveProperty('verifiedBy');
    expect(first).not.toHaveProperty('proofUrl');
  });
});
