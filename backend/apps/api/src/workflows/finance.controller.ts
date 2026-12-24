import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { PaymentStatus, Prisma } from '@operix/database';
import { DatabaseService } from '../platform/database.module';
import { documentNumber } from '../platform/numbering';
import { serializable } from '../platform/transaction';
import type { AuthenticatedRequest, AuthContext } from '../security/request-context';
import { financialWhere, requireRecordReference, validateBranch } from '../security/authorization';
import { RequirePermissions } from '../security/permissions.decorator';
import { DecimalInput, money } from './decimal';
import { jsonObject } from '../security/authorization';
import { documentBrand, template } from './document-templates';

class InvoiceDto {
  @IsUUID() customerId!: string;
  @IsOptional() @IsUUID() branchId?: string;
  @IsString() @MinLength(1) @MaxLength(100) number!: string;
  @IsIn(['USD', 'EUR', 'GNF']) currency!: string;
  @DecimalInput(2) subtotal!: string | number;
  @DecimalInput(2) tax!: string | number;
  @IsOptional() @IsDateString() dueAt?: string;
}
class AllocationDto {
  @IsUUID() invoiceId!: string;
  @DecimalInput(2, true) amount!: string | number;
}
class PaymentDto {
  @IsUUID() customerId!: string;
  @IsOptional() @IsUUID() branchId?: string;
  @IsString() @MinLength(1) @MaxLength(100) number!: string;
  @DecimalInput(2, true) amount!: string | number;
  @IsIn(['USD', 'EUR', 'GNF']) currency!: string;
  @IsString() @MinLength(1) @MaxLength(80) method!: string;
  @IsOptional() @IsString() @MaxLength(200) reference?: string;
  @IsDateString() receivedAt!: string;
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => AllocationDto)
  allocations!: AllocationDto[];
}

class LedgerQuery {
  @IsOptional() @IsString() @MaxLength(100) search?: string;
  @IsOptional() @IsUUID() customerId?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100_000) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}
class InvoiceQuery extends LedgerQuery {
  /** OPEN and OVERDUE are views over the balance and due date, not stored statuses. */
  @IsOptional()
  @IsIn(['OPEN', 'OVERDUE', 'DRAFT', 'ISSUED', 'PARTIAL', 'PAID', 'CANCELLED'])
  status?: string;
}
class ReportQuery {
  @IsDateString({ strict: true }) from!: string;
  @IsDateString({ strict: true }) to!: string;
  @IsIn(['USD', 'EUR', 'GNF']) currency!: string;
}
class PaymentQuery extends LedgerQuery {
  @IsOptional() @IsIn(Object.values(PaymentStatus)) status?: PaymentStatus;
}

const ZERO = new Prisma.Decimal(0);
const DAY = 86_400_000;
/** Due dates are stored as midnight UTC of a calendar day: due today is not overdue yet. */
const startOfToday = (now = new Date()) =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
const OPEN_INVOICE = { status: { notIn: ['PAID', 'CANCELLED'] } };
function invoiceStatus(status?: string): Prisma.InvoiceWhereInput[] {
  if (!status) return [];
  if (status === 'OPEN') return [OPEN_INVOICE];
  if (status === 'OVERDUE') return [OPEN_INVOICE, { dueAt: { lt: startOfToday() } }];
  return [{ status }];
}

type StoredPayment = Prisma.PaymentGetPayload<{ include: { allocations: true } }>;
function sameRequest(
  payment: StoredPayment,
  body: PaymentDto,
  amount: Prisma.Decimal,
  allocations: Array<{ invoiceId: string; amount: Prisma.Decimal }>,
) {
  return (
    payment.customerId === body.customerId &&
    payment.branchId === (body.branchId ?? null) &&
    payment.currency === body.currency &&
    payment.amount.equals(amount) &&
    payment.method === body.method &&
    payment.reference === (body.reference ?? null) &&
    payment.receivedAt.getTime() === new Date(body.receivedAt).getTime() &&
    payment.allocations.length === allocations.length &&
    allocations.every((a) =>
      payment.allocations.some((p) => p.invoiceId === a.invoiceId && p.amount.equals(a.amount)),
    )
  );
}
async function customer(
  db: Prisma.TransactionClient,
  ctx: AuthContext,
  customerId: string,
  branchId?: string | null,
) {
  await validateBranch(db, ctx, branchId);
  const c = await requireRecordReference(db, ctx, 'customers', customerId);
  if (c.branchId !== (branchId ?? null))
    throw new BadRequestException('Customer and transaction must belong to the same branch');
}

@ApiTags('Finance')
@Controller('finance')
export class FinanceController {
  constructor(private readonly db: DatabaseService) {}

  /** Without `page`, the latest rows as an array (earlier clients); with it, a filtered page. */
  @RequirePermissions('invoices.view')
  @Get('invoices')
  async listInvoices(@Req() r: AuthenticatedRequest, @Query() q: InvoiceQuery = {}) {
    const scope = financialWhere(r.auth);
    const search = q.search?.trim();
    const filters: Prisma.InvoiceWhereInput[] = [
      ...invoiceStatus(q.status),
      ...(q.customerId ? [{ customerId: q.customerId }] : []),
      ...(search
        ? [
            {
              OR: [
                { number: { contains: search, mode: 'insensitive' as const } },
                { customer: { name: { contains: search, mode: 'insensitive' as const } } },
              ],
            },
          ]
        : []),
    ];
    const where: Prisma.InvoiceWhereInput = filters.length ? { AND: [scope, ...filters] } : scope;
    const take = q.limit ?? (q.page ? 25 : 100);
    const rows = await this.db.invoice.findMany({
      where,
      take,
      skip: ((q.page ?? 1) - 1) * take,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        customerId: true,
        branchId: true,
        number: true,
        currency: true,
        total: true,
        paid: true,
        status: true,
        dueAt: true,
        createdAt: true,
        customer: { select: { name: true } },
      },
    });
    const today = startOfToday();
    const data = rows.map(({ customer: payer, ...row }) => ({
      ...row,
      customerName: payer?.name ?? null,
      outstanding: row.total.sub(row.paid).toFixed(),
      overdue: !!row.dueAt && row.dueAt < today && !['PAID', 'CANCELLED'].includes(row.status),
    }));
    if (!q.page) return data;
    const total = await this.db.invoice.count({ where });
    return { data, meta: { page: q.page, limit: take, total, pages: Math.ceil(total / take) } };
  }

  @RequirePermissions('invoices.view')
  @Get('invoices/:id')
  async getInvoice(@Param('id', ParseUUIDPipe) id: string, @Req() r: AuthenticatedRequest) {
    const row = await this.db.invoice.findFirst({
      where: { AND: [financialWhere(r.auth), { id }] },
      select: {
        id: true,
        customerId: true,
        branchId: true,
        number: true,
        currency: true,
        subtotal: true,
        tax: true,
        total: true,
        paid: true,
        status: true,
        dueAt: true,
      },
    });
    if (!row) throw new NotFoundException('Invoice not found');
    return row;
  }

  @RequirePermissions('payments.view')
  @Get('payments')
  async listPayments(@Req() r: AuthenticatedRequest, @Query() q: PaymentQuery = {}) {
    const scope = financialWhere(r.auth);
    const search = q.search?.trim();
    const contains = { contains: search, mode: 'insensitive' as const };
    const filters: Prisma.PaymentWhereInput[] = [
      ...(q.status ? [{ status: q.status }] : []),
      ...(q.customerId ? [{ customerId: q.customerId }] : []),
      ...(search
        ? [
            {
              OR: [{ number: contains }, { reference: contains }, { customer: { name: contains } }],
            },
          ]
        : []),
    ];
    const where: Prisma.PaymentWhereInput = filters.length ? { AND: [scope, ...filters] } : scope;
    const take = q.limit ?? (q.page ? 25 : 100);
    const rows = await this.db.payment.findMany({
      where,
      take,
      skip: ((q.page ?? 1) - 1) * take,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        customerId: true,
        branchId: true,
        number: true,
        currency: true,
        amount: true,
        method: true,
        reference: true,
        status: true,
        receivedAt: true,
        verifiedAt: true,
        customer: { select: { name: true } },
        allocations: { select: { invoice: { select: { number: true } } } },
      },
    });
    const data = rows.map(({ customer: payer, allocations, ...row }) => ({
      ...row,
      customerName: payer?.name ?? null,
      invoices: (allocations ?? []).map((a) => a.invoice.number),
    }));
    if (!q.page) return data;
    const total = await this.db.payment.count({ where });
    return { data, meta: { page: q.page, limit: take, total, pages: Math.ceil(total / take) } };
  }

  @RequirePermissions('payments.view')
  @Get('payments/:id')
  async getPayment(@Param('id', ParseUUIDPipe) id: string, @Req() r: AuthenticatedRequest) {
    const row = await this.db.payment.findFirst({
      where: { AND: [financialWhere(r.auth), { id }] },
      select: {
        id: true,
        customerId: true,
        branchId: true,
        number: true,
        currency: true,
        amount: true,
        status: true,
        receivedAt: true,
      },
    });
    if (!row) throw new NotFoundException('Payment not found');
    return row;
  }

  @RequirePermissions('receipts.view')
  @Get('payments/:id/receipt')
  async receipt(@Param('id', ParseUUIDPipe) id: string, @Req() r: AuthenticatedRequest) {
    const row = await this.db.payment.findFirst({
      where: { AND: [financialWhere(r.auth), { id, status: 'VERIFIED' }] },
      include: { allocations: { include: { invoice: { select: { number: true } } } } },
    });
    if (!row) throw new NotFoundException('Verified payment not found');
    // Payment numbers are unique per tenant. Derivation is stable across retries;
    // receipts never exist before authoritative payment verification.
    return {
      document: jsonObject(row.data).receipt ?? null,
      number: `RCT-${row.number}`,
      paymentId: row.id,
      customerId: row.customerId,
      currency: row.currency,
      amount: row.amount,
      issuedAt: row.verifiedAt,
      allocations: row.allocations.map((a) => ({
        invoiceId: a.invoiceId,
        invoiceNumber: a.invoice.number,
        amount: a.amount,
      })),
    };
  }

  @RequirePermissions('invoices.create')
  @Post('invoices')
  createInvoice(@Body() b: InvoiceDto, @Req() r: AuthenticatedRequest) {
    const subtotal = money(b.subtotal, b.currency),
      tax = money(b.tax, b.currency);
    const total = money(subtotal.add(tax).toFixed(), b.currency);
    return serializable(this.db, async (tx) => {
      await customer(tx, r.auth, b.customerId, b.branchId);
      return tx.invoice.create({
        data: {
          ...b,
          subtotal,
          tax,
          total,
          dueAt: b.dueAt ? new Date(b.dueAt) : undefined,
          organizationId: r.auth.organizationId,
          createdBy: r.auth.userId,
        },
      });
    });
  }

  @RequirePermissions('payments.record')
  @Post('payments')
  async recordPayment(@Body() b: PaymentDto, @Req() r: AuthenticatedRequest) {
    const amount = money(b.amount, b.currency, true);
    const allocations = b.allocations.map((a) => ({
      invoiceId: a.invoiceId,
      amount: money(a.amount, b.currency, true),
    }));
    if (new Set(allocations.map((a) => a.invoiceId)).size !== allocations.length)
      throw new BadRequestException('Duplicate invoice allocation');
    if (allocations.reduce((sum, a) => sum.add(a.amount), new Prisma.Decimal(0)).gt(amount))
      throw new BadRequestException('Allocated amount exceeds payment amount');
    const execute = () =>
      serializable(this.db, async (tx) => {
        await customer(tx, r.auth, b.customerId, b.branchId);
        const existing = await tx.payment.findFirst({
          where: { organizationId: r.auth.organizationId, number: b.number },
          include: { allocations: true },
        });
        if (existing) {
          const visible = await tx.payment.findFirst({
            where: { AND: [financialWhere(r.auth), { id: existing.id }] },
          });
          if (!visible || !sameRequest(existing, b, amount, allocations))
            throw new ConflictException('Payment number already used for a different request');
          return existing;
        }
        for (const allocation of allocations) {
          const invoice = await tx.invoice.findFirst({
            where: { AND: [financialWhere(r.auth), { id: allocation.invoiceId }] },
          });
          if (
            !invoice ||
            invoice.customerId !== b.customerId ||
            invoice.currency !== b.currency ||
            invoice.branchId !== (b.branchId ?? null) ||
            invoice.status === 'CANCELLED'
          )
            throw new BadRequestException(
              'Invoice does not match customer, currency, branch or access scope',
            );
          if (allocation.amount.gt(invoice.total.sub(invoice.paid)))
            throw new BadRequestException('Payment is more than the invoice balance');
        }
        return tx.payment.create({
          data: {
            organizationId: r.auth.organizationId,
            branchId: b.branchId,
            customerId: b.customerId,
            number: b.number,
            amount,
            currency: b.currency,
            method: b.method,
            reference: b.reference,
            receivedAt: new Date(b.receivedAt),
            createdBy: r.auth.userId,
            allocations: { create: allocations },
          },
          include: { allocations: true },
        });
      });
    try {
      return await execute();
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') return execute();
      throw e;
    }
  }

  @RequirePermissions('payments.verify')
  @Post('payments/:id/verify')
  verify(@Param('id', ParseUUIDPipe) id: string, @Req() r: AuthenticatedRequest) {
    return serializable(this.db, async (tx) => {
      const payment = await tx.payment.findFirst({
        where: { AND: [financialWhere(r.auth), { id }] },
        include: { allocations: true },
      });
      if (!payment) throw new NotFoundException('Payment not found');
      if (!['PENDING_VERIFICATION', 'VERIFIED'].includes(payment.status))
        throw new BadRequestException('Payment cannot be verified');
      await customer(tx, r.auth, payment.customerId, payment.branchId);
      const amount = money(payment.amount.toFixed(), payment.currency, true);
      const sum = payment.allocations.reduce(
        (s, a) => s.add(money(a.amount.toFixed(), payment.currency, true)),
        new Prisma.Decimal(0),
      );
      if (sum.gt(amount)) throw new BadRequestException('Allocated amount exceeds payment amount');
      for (const allocation of [...payment.allocations].sort((a, b) =>
        a.invoiceId.localeCompare(b.invoiceId),
      )) {
        const invoice = await tx.invoice.findFirst({
          where: { AND: [financialWhere(r.auth), { id: allocation.invoiceId }] },
        });
        if (
          !invoice ||
          invoice.customerId !== payment.customerId ||
          invoice.currency !== payment.currency ||
          invoice.branchId !== payment.branchId ||
          invoice.status === 'CANCELLED'
        )
          throw new BadRequestException('Invalid invoice allocation');
        const ledger = await tx.paymentAllocation.aggregate({
          where: {
            organizationId: r.auth.organizationId,
            invoiceId: invoice.id,
            payment: { status: 'VERIFIED' },
          },
          _sum: { amount: true },
        });
        const authoritative = ledger._sum.amount ?? new Prisma.Decimal(0);
        if (!invoice.paid.equals(authoritative))
          throw new ConflictException('Invoice balance requires reconciliation before posting');
        if (payment.status === 'VERIFIED') continue;
        const paid = authoritative.add(allocation.amount);
        if (paid.gt(invoice.total)) throw new BadRequestException('Payment would overpay invoice');
        await tx.invoice.update({
          where: { id: invoice.id },
          data: { paid, status: paid.equals(invoice.total) ? 'PAID' : 'PARTIAL' },
        });
      }
      if (payment.status === 'VERIFIED') return payment;
      const org = await tx.organization.findUniqueOrThrow({ where: { id: r.auth.organizationId } });
      const payer = await tx.businessRecord.findFirstOrThrow({
        where: { id: payment.customerId, organizationId: org.id },
      });
      const business = jsonObject(jsonObject(org.settings).business);
      const invoiceBalances = await tx.invoice.findMany({
        where: { organizationId: org.id, id: { in: payment.allocations.map((a) => a.invoiceId) } },
        select: { number: true, total: true, paid: true },
      });
      const receipt = {
        ...template(
          'payment_receipt',
          String(business.language ?? 'fr'),
          String(business.format ?? 'receipt'),
        ),
        blank: false,
        number: await documentNumber(
          tx,
          org,
          'payment_receipt',
          payment.branchId,
          () => `RCT-${payment.number}`,
        ),
        issuedAt: new Date().toISOString(),
        issuedDate: new Intl.DateTimeFormat('en-CA', { timeZone: org.timezone }).format(new Date()),
        brand: documentBrand(org),
        customer: { name: payer.name },
        currency: payment.currency,
        total: payment.amount.toFixed(),
        method: payment.method,
        reference: payment.reference,
        outstanding: invoiceBalances
          .reduce((sum, i) => sum.add(i.total.sub(i.paid)), new Prisma.Decimal(0))
          .toFixed(),
        invoiceBalances: invoiceBalances.map((i) => ({
          number: i.number,
          paid: i.paid.toFixed(),
          outstanding: i.total.sub(i.paid).toFixed(),
        })),
        allocations: payment.allocations.map((a) => ({
          invoiceId: a.invoiceId,
          amount: a.amount.toFixed(),
        })),
      };
      return tx.payment.update({
        where: { id },
        data: {
          status: 'VERIFIED',
          verifiedBy: r.auth.userId,
          verifiedAt: new Date(),
          data: { ...jsonObject(payment.data), receipt },
        },
      });
    });
  }

  /**
   * What the dashboard and the invoice screen need at a glance, per currency and never
   * added across currencies: six months of sales against receipts, what customers owe
   * and for how long, and how many payments still wait for confirmation.
   */
  @RequirePermissions('invoices.view', 'payments.view', 'balances.view')
  @Get('overview')
  async overview(@Req() r: AuthenticatedRequest) {
    const scope = financialWhere(r.auth);
    const now = new Date();
    const today = startOfToday(now);
    const daysAgo = (days: number) => new Date(today.getTime() - days * DAY);
    const months = Array.from({ length: 6 }, (_, i) => {
      const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5 + i, 1));
      const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 4 + i, 1));
      return { key: from.toISOString().slice(0, 7), from, to };
    });
    const ages: Array<[key: string, dueAt: Prisma.InvoiceWhereInput]> = [
      ['current', { OR: [{ dueAt: null }, { dueAt: { gte: today } }] }],
      ['days30', { dueAt: { gte: daysAgo(30), lt: today } }],
      ['days60', { dueAt: { gte: daysAgo(60), lt: daysAgo(30) } }],
      ['older', { dueAt: { lt: daysAgo(60) } }],
    ];
    const [invoiced, collected, aged, pending] = await Promise.all([
      Promise.all(
        months.map(({ from, to }) =>
          this.db.invoice.groupBy({
            by: ['currency'],
            where: {
              AND: [scope, { status: { not: 'CANCELLED' }, createdAt: { gte: from, lt: to } }],
            },
            _sum: { total: true },
          }),
        ),
      ),
      Promise.all(
        months.map(({ from, to }) =>
          this.db.payment.groupBy({
            by: ['currency'],
            where: { AND: [scope, { status: 'VERIFIED', receivedAt: { gte: from, lt: to } }] },
            _sum: { amount: true },
          }),
        ),
      ),
      Promise.all(
        ages.map(([, dueAt]) =>
          this.db.invoice.groupBy({
            by: ['currency'],
            where: { AND: [scope, OPEN_INVOICE, dueAt] },
            _sum: { total: true, paid: true },
            _count: { _all: true },
          }),
        ),
      ),
      this.db.payment.count({ where: { AND: [scope, { status: 'PENDING_VERIFICATION' }] } }),
    ]);
    const currencies = [
      ...new Set([...invoiced, ...collected, ...aged].flat().map((row) => row.currency)),
    ].sort();
    return {
      pendingPayments: pending,
      currencies: currencies.map((currency) => {
        const receivables = ages.map(([key], i) => {
          const row = aged[i]!.find((x) => x.currency === currency);
          return {
            key,
            count: row?._count._all ?? 0,
            amount: (row?._sum.total ?? ZERO).sub(row?._sum.paid ?? ZERO),
          };
        });
        const sum = (rows: typeof receivables) =>
          rows.reduce((total, row) => total.add(row.amount), ZERO).toFixed();
        const count = (rows: typeof receivables) => rows.reduce((n, row) => n + row.count, 0);
        const late = receivables.filter((row) => row.key !== 'current');
        return {
          currency,
          outstanding: sum(receivables),
          openInvoices: count(receivables),
          overdue: sum(late),
          overdueInvoices: count(late),
          receivables: receivables.map((row) => ({ ...row, amount: row.amount.toFixed() })),
          months: months.map(({ key }, i) => ({
            month: key,
            invoiced: (
              invoiced[i]!.find((x) => x.currency === currency)?._sum.total ?? ZERO
            ).toFixed(),
            collected: (
              collected[i]!.find((x) => x.currency === currency)?._sum.amount ?? ZERO
            ).toFixed(),
          })),
        };
      }),
    };
  }

  /**
   * Sales, tax and receipts of a period in one currency. Cancelled and draft invoices
   * are not sales, and only confirmed payments count as money received.
   */
  @RequirePermissions('reports.view', 'invoices.view', 'payments.view', 'balances.view')
  @Get('report')
  async report(@Req() r: AuthenticatedRequest, @Query() q: ReportQuery) {
    const from = new Date(`${q.from.slice(0, 10)}T00:00:00Z`);
    const until = new Date(new Date(`${q.to.slice(0, 10)}T00:00:00Z`).getTime() + DAY);
    if (until <= from) throw new BadRequestException('The period must end after it starts');
    if (until.getTime() - from.getTime() > 367 * DAY)
      throw new BadRequestException('A report covers at most one year');
    const scope = financialWhere(r.auth);
    const period = { gte: from, lt: until };
    const [invoices, payments] = await Promise.all([
      this.db.invoice.findMany({
        where: {
          AND: [
            scope,
            {
              currency: q.currency,
              createdAt: period,
              status: { notIn: ['DRAFT', 'CANCELLED'] },
            },
          ],
        },
        select: {
          id: true,
          createdAt: true,
          subtotal: true,
          tax: true,
          total: true,
          customerId: true,
          customer: { select: { name: true } },
        },
      }),
      this.db.payment.findMany({
        where: {
          AND: [scope, { currency: q.currency, receivedAt: period, status: 'VERIFIED' }],
        },
        select: { receivedAt: true, amount: true, method: true },
      }),
    ]);
    // Lines live in the issued document; the ids are already limited to what the caller may see.
    const products = invoices.length
      ? await this.db.$queryRaw<Array<{ name: string; quantity: string; total: string }>>`
          SELECT min(line->>'description') AS name,
            sum((line->>'quantity')::numeric)::text AS quantity,
            sum((line->>'lineTotal')::numeric)::text AS total
          FROM "Invoice" invoice
          CROSS JOIN LATERAL jsonb_array_elements(
            CASE WHEN jsonb_typeof(invoice.data #> '{document,items}') = 'array'
              THEN invoice.data #> '{document,items}' ELSE '[]'::jsonb END) line
          WHERE invoice.id = ANY(${invoices.map((i) => i.id)}::uuid[])
          GROUP BY lower(trim(line->>'description'))
          ORDER BY sum((line->>'lineTotal')::numeric) DESC NULLS LAST
          LIMIT 10`
      : [];
    const months = new Map<string, Record<'invoiced' | 'tax' | 'collected', Prisma.Decimal>>();
    for (const at = new Date(from); at < until; at.setUTCMonth(at.getUTCMonth() + 1, 1))
      months.set(at.toISOString().slice(0, 7), { invoiced: ZERO, tax: ZERO, collected: ZERO });
    const customers = new Map<string, { name: string; count: number; total: Prisma.Decimal }>();
    const methods = new Map<string, { count: number; total: Prisma.Decimal }>();
    const totals = { subtotal: ZERO, tax: ZERO, total: ZERO, collected: ZERO };
    for (const row of invoices) {
      const month = months.get(row.createdAt.toISOString().slice(0, 7))!;
      month.invoiced = month.invoiced.add(row.total);
      month.tax = month.tax.add(row.tax);
      totals.subtotal = totals.subtotal.add(row.subtotal);
      totals.tax = totals.tax.add(row.tax);
      totals.total = totals.total.add(row.total);
      const buyer = customers.get(row.customerId) ?? {
        name: row.customer.name,
        count: 0,
        total: ZERO,
      };
      customers.set(row.customerId, {
        ...buyer,
        count: buyer.count + 1,
        total: buyer.total.add(row.total),
      });
    }
    for (const row of payments) {
      const month = months.get(row.receivedAt.toISOString().slice(0, 7))!;
      month.collected = month.collected.add(row.amount);
      totals.collected = totals.collected.add(row.amount);
      const method = methods.get(row.method) ?? { count: 0, total: ZERO };
      methods.set(row.method, { count: method.count + 1, total: method.total.add(row.amount) });
    }
    const ranked = <T extends { total: Prisma.Decimal }>(rows: T[]) =>
      rows
        .sort((a, b) => b.total.comparedTo(a.total))
        .map((row) => ({ ...row, total: row.total.toFixed() }));
    return {
      currency: q.currency,
      from: q.from.slice(0, 10),
      to: q.to.slice(0, 10),
      invoices: invoices.length,
      payments: payments.length,
      subtotal: totals.subtotal.toFixed(),
      tax: totals.tax.toFixed(),
      invoiced: totals.total.toFixed(),
      collected: totals.collected.toFixed(),
      months: [...months].map(([month, sums]) => ({
        month,
        invoiced: sums.invoiced.toFixed(),
        tax: sums.tax.toFixed(),
        collected: sums.collected.toFixed(),
      })),
      customers: ranked([...customers].map(([id, row]) => ({ id, ...row }))).slice(0, 10),
      products,
      methods: ranked([...methods].map(([method, row]) => ({ method, ...row }))),
    };
  }

  @RequirePermissions('reports.view', 'invoices.view', 'payments.view', 'balances.view')
  @Get('summary')
  async summary(@Req() r: AuthenticatedRequest) {
    const [invoices, payments] = await this.db.$transaction(
      [
        this.db.invoice.groupBy({
          by: ['currency'],
          orderBy: { currency: 'asc' },
          where: financialWhere(r.auth),
          _sum: { total: true, paid: true },
          _count: true,
        }),
        this.db.payment.groupBy({
          by: ['currency'],
          orderBy: { currency: 'asc' },
          where: { ...financialWhere(r.auth), status: 'VERIFIED' },
          _sum: { amount: true },
          _count: true,
        }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    return { invoices, payments };
  }
}
