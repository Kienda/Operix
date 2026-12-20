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
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Prisma, type BusinessRecord } from '@operix/database';
import { DatabaseService } from '../platform/database.module';
import { nextNumber } from '../platform/numbering';
import { serializable } from '../platform/transaction';
import {
  jsonObject,
  membershipWhere,
  recordWhere,
  requirePermissions,
} from '../security/authorization';
import { RequirePermissions } from '../security/permissions.decorator';
import type { AuthContext, AuthenticatedRequest } from '../security/request-context';
import { money } from './decimal';

const MODULE = 'payslips';
const CURRENCIES = ['USD', 'EUR', 'GNF'];
const DAY = /^\d{4}-\d{2}-\d{2}$/;

class PayLineDto {
  @IsString() @MinLength(1) @MaxLength(120) label!: string;
  @IsString() @Matches(/^\d{1,14}(\.\d{1,2})?$/) amount!: string;
}
export class PayslipDto {
  /** The person's Operix account; they must belong to this organization. */
  @IsUUID() userId!: string;
  @Matches(DAY) @IsDateString({ strict: true }) periodStart!: string;
  @Matches(DAY) @IsDateString({ strict: true }) periodEnd!: string;
  @Matches(DAY) @IsDateString({ strict: true }) payDate!: string;
  @IsIn(CURRENCIES) currency!: string;
  @IsOptional() @IsString() @MaxLength(1000) notes?: string;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @Type(() => PayLineDto)
  earnings!: PayLineDto[];
  @IsArray()
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @Type(() => PayLineDto)
  deductions!: PayLineDto[];
}
class ReasonDto {
  @IsString() @MinLength(5) @MaxLength(500) reason!: string;
}

/**
 * Adds up the lines HR entered. Operix applies no salary, tax or contribution
 * rule: every amount on a paystub is one a person typed.
 */
export function totalPayslip(input: Pick<PayslipDto, 'currency' | 'earnings' | 'deductions'>) {
  const lines = (items: PayLineDto[]) =>
    items.map((item) => {
      const label = item.label.trim();
      if (!label) throw new BadRequestException('Every pay line needs a description');
      return { label, amount: money(item.amount, input.currency, true).toFixed() };
    });
  const sum = (items: { amount: string }[]) =>
    items.reduce((total, item) => total.add(item.amount), new Prisma.Decimal(0));
  const earnings = lines(input.earnings);
  const deductions = lines(input.deductions);
  const gross = sum(earnings);
  const deducted = sum(deductions);
  const net = gross.sub(deducted);
  if (net.isNegative()) throw new BadRequestException('Deductions cannot exceed earnings');
  return {
    earnings,
    deductions,
    gross: gross.toFixed(),
    totalDeductions: deducted.toFixed(),
    net: net.toFixed(),
  };
}

/** The paystub itself, without who prepared it or why one was withdrawn. */
function document(record: BusinessRecord) {
  const data = jsonObject(record.data);
  return {
    id: record.id,
    number: record.number,
    status: record.status,
    employeeName: record.name,
    ...Object.fromEntries(
      [
        'periodStart',
        'periodEnd',
        'payDate',
        'currency',
        'earnings',
        'deductions',
        'gross',
        'totalDeductions',
        'net',
        'notes',
        'issuedAt',
      ].map((key) => [key, data[key] ?? null]),
    ),
  } as unknown as Record<string, unknown> & { id: string; periodEnd: string | null };
}
const managed = (record: BusinessRecord) => {
  const data = jsonObject(record.data);
  return {
    ...document(record),
    userId: data.userId,
    withdrawnReason: data.withdrawnReason ?? null,
  };
};
const summary = ({
  earnings: _e,
  deductions: _d,
  notes: _n,
  ...row
}: ReturnType<typeof document>) => row;

/**
 * Paystubs: DRAFT → (issue) APPROVED → (withdraw) CANCELLED. An issued paystub is
 * never edited; a mistake is withdrawn and replaced, so history stays truthful.
 */
@ApiTags('Paystubs')
@Controller('payslips')
export class PayslipsController {
  constructor(private readonly db: DatabaseService) {}

  // ------------------------------------------------------------ employee
  /** The person comes from the session; no user or employee ID is accepted. */
  private ownWhere(ctx: AuthContext): Prisma.BusinessRecordWhereInput {
    return {
      organizationId: ctx.organizationId,
      module: MODULE,
      status: 'APPROVED',
      archivedAt: null,
      data: { path: ['userId'], equals: ctx.userId },
    };
  }

  @RequirePermissions('payroll.view_own')
  @Get('mine')
  async mine(@Req() r: AuthenticatedRequest) {
    const records = await this.db.businessRecord.findMany({ where: this.ownWhere(r.auth) });
    return {
      data: records
        .map((record) => summary(document(record)))
        .sort((a, b) => String(b.periodEnd).localeCompare(String(a.periodEnd))),
    };
  }

  @RequirePermissions('payroll.view_own')
  @Get('mine/:id')
  async myPayslip(@Param('id', ParseUUIDPipe) id: string, @Req() r: AuthenticatedRequest) {
    const record = await this.db.businessRecord.findFirst({
      where: { AND: [this.ownWhere(r.auth), { id }] },
    });
    // Same answer for a colleague's, a draft and an unknown ID.
    if (!record) throw new NotFoundException('Paystub not found');
    return document(record);
  }

  // ------------------------------------------------------------- payroll
  @RequirePermissions('payroll.view')
  @Get()
  async list(
    @Req() r: AuthenticatedRequest,
    @Query('page') rawPage = '1',
    @Query('status') status?: string,
  ) {
    const page = Number(rawPage);
    if (!Number.isInteger(page) || page < 1) throw new BadRequestException('Invalid pagination');
    if (status && !['DRAFT', 'APPROVED', 'CANCELLED'].includes(status))
      throw new BadRequestException('Invalid record status');
    const limit = 25;
    const where: Prisma.BusinessRecordWhereInput = {
      AND: [recordWhere(r.auth, MODULE), ...(status ? [{ status: status as 'DRAFT' }] : [])],
    };
    const [records, total] = await this.db.$transaction([
      this.db.businessRecord.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip: (page - 1) * limit,
      }),
      this.db.businessRecord.count({ where }),
    ]);
    return {
      data: records.map((record) => summary(document(record))),
      meta: { page, limit, total, pages: Math.ceil(total / limit) },
    };
  }

  /** Active staff in the caller's scope who can receive a paystub. */
  @RequirePermissions('payroll.process')
  @Get('people')
  async people(@Req() r: AuthenticatedRequest) {
    const members = await this.db.organizationUser.findMany({
      where: this.staffWhere(r.auth),
      select: { userId: true, user: { select: { firstName: true, lastName: true, email: true } } },
    });
    return members
      .map(({ userId, user }) => ({
        userId,
        name: `${user.firstName} ${user.lastName}`,
        email: user.email,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  @RequirePermissions('payroll.view')
  @Get(':id')
  async get(@Param('id', ParseUUIDPipe) id: string, @Req() r: AuthenticatedRequest) {
    return managed(await this.load(this.db, r.auth, id));
  }

  @RequirePermissions('payroll.process')
  @Post()
  create(@Body() body: PayslipDto, @Req() r: AuthenticatedRequest) {
    return serializable(this.db, async (tx) => {
      const prepared = await this.prepare(tx, r.auth, body);
      const record = await tx.businessRecord.create({
        data: {
          ...prepared,
          organizationId: r.auth.organizationId,
          module: MODULE,
          type: 'payslip',
          number: await nextNumber(tx, r.auth.organizationId, MODULE),
          createdBy: r.auth.userId,
          updatedBy: r.auth.userId,
        },
      });
      await this.audit(tx, r.auth, record.id, 'PAYSLIP_CREATED');
      return managed(record);
    });
  }

  @RequirePermissions('payroll.process')
  @Put(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: PayslipDto,
    @Req() r: AuthenticatedRequest,
  ) {
    return serializable(this.db, async (tx) => {
      const current = await this.load(tx, r.auth, id);
      if (current.status !== 'DRAFT')
        throw new BadRequestException('Only draft paystubs can be edited');
      const record = await tx.businessRecord.update({
        where: { id },
        data: { ...(await this.prepare(tx, r.auth, body, id)), updatedBy: r.auth.userId },
      });
      await this.audit(tx, r.auth, id, 'PAYSLIP_UPDATED');
      return managed(record);
    });
  }

  /** Makes the paystub visible to the employee. */
  @RequirePermissions('payroll.approve')
  @Post(':id/issue')
  issue(@Param('id', ParseUUIDPipe) id: string, @Req() r: AuthenticatedRequest) {
    return serializable(this.db, async (tx) => {
      const current = await this.load(tx, r.auth, id);
      if (current.status === 'APPROVED') return managed(current); // idempotent replay
      if (current.status !== 'DRAFT')
        throw new BadRequestException('Only draft paystubs can be issued');
      const record = await tx.businessRecord.update({
        where: { id },
        data: {
          status: 'APPROVED',
          data: {
            ...jsonObject(current.data),
            issuedAt: new Date().toISOString(),
            issuedBy: r.auth.userId,
          } as Prisma.InputJsonValue,
          updatedBy: r.auth.userId,
        },
      });
      await this.audit(tx, r.auth, id, 'PAYSLIP_ISSUED');
      return managed(record);
    });
  }

  /** Discards a draft, or withdraws an issued paystub from the employee. */
  @RequirePermissions('payroll.view')
  @Post(':id/withdraw')
  withdraw(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ReasonDto,
    @Req() r: AuthenticatedRequest,
  ) {
    return serializable(this.db, async (tx) => {
      const current = await this.load(tx, r.auth, id);
      requirePermissions(
        r.auth,
        current.status === 'DRAFT' ? 'payroll.process' : 'payroll.approve',
      );
      if (current.status === 'CANCELLED') return managed(current); // idempotent replay
      const record = await tx.businessRecord.update({
        where: { id },
        data: {
          status: 'CANCELLED',
          data: {
            ...jsonObject(current.data),
            withdrawnReason: body.reason.trim(),
          } as Prisma.InputJsonValue,
          updatedBy: r.auth.userId,
        },
      });
      await this.audit(tx, r.auth, id, 'PAYSLIP_WITHDRAWN');
      return managed(record);
    });
  }

  private staffWhere(ctx: AuthContext): Prisma.OrganizationUserWhereInput {
    return {
      ...membershipWhere(ctx),
      status: 'ACTIVE',
      user: { status: 'ACTIVE' },
      role: { dataScope: { not: 'customer' } },
    };
  }

  private async load(
    tx: Pick<Prisma.TransactionClient, 'businessRecord'>,
    ctx: AuthContext,
    id: string,
  ) {
    const record = await tx.businessRecord.findFirst({
      where: { AND: [recordWhere(ctx, MODULE), { id }] },
    });
    if (!record) throw new NotFoundException('Paystub not found');
    return record;
  }

  private async prepare(
    tx: Prisma.TransactionClient,
    ctx: AuthContext,
    body: PayslipDto,
    exceptId?: string,
  ) {
    if (body.periodEnd < body.periodStart)
      throw new BadRequestException('The pay period must end on or after its start');
    const totals = totalPayslip(body);
    const member = await tx.organizationUser.findFirst({
      where: { AND: [this.staffWhere(ctx), { userId: body.userId }] },
      include: { user: { select: { firstName: true, lastName: true } } },
    });
    if (!member)
      throw new BadRequestException('This person is not active staff in your access scope');
    const duplicate = await tx.businessRecord.findFirst({
      where: {
        organizationId: ctx.organizationId,
        module: MODULE,
        status: { in: ['DRAFT', 'APPROVED'] },
        ...(exceptId ? { id: { not: exceptId } } : {}),
        AND: [
          { data: { path: ['userId'], equals: body.userId } },
          { data: { path: ['periodStart'], equals: body.periodStart } },
          { data: { path: ['periodEnd'], equals: body.periodEnd } },
        ],
      },
      select: { id: true },
    });
    if (duplicate)
      throw new ConflictException('This person already has a paystub for this pay period');
    return {
      // Keeps the record inside the branch scope of whoever prepares it.
      branchId:
        member.branchIds.find((id) => !ctx.branchIds.length || ctx.branchIds.includes(id)) ?? null,
      name: `${member.user.firstName} ${member.user.lastName}`,
      data: {
        userId: body.userId,
        periodStart: body.periodStart,
        periodEnd: body.periodEnd,
        payDate: body.payDate,
        currency: body.currency,
        notes: body.notes?.trim() || null,
        ...totals,
      } as Prisma.InputJsonValue,
    };
  }

  /** Records who did what, never the amounts. */
  private audit(tx: Prisma.TransactionClient, ctx: AuthContext, id: string, action: string) {
    return tx.auditLog.create({
      data: {
        organizationId: ctx.organizationId,
        userId: ctx.userId,
        action,
        resource: MODULE,
        resourceId: id,
      },
    });
  }
}
