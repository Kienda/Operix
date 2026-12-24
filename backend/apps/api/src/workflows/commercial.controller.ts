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
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
  ValidateNested,
  IsDateString,
  Matches,
} from 'class-validator';
import { Type } from 'class-transformer';
import { Prisma } from '@operix/database';
import { DatabaseService } from '../platform/database.module';
import { BUSINESS_PROFILES } from '../platform/business-profiles';
import { assignedEntitlements, subscriptionReadOnly } from '../platform/entitlements';
import { documentNumber, nextNumber } from '../platform/numbering';
import { serializable } from '../platform/transaction';
import {
  financialWhere,
  inventoryWhere,
  jsonObject,
  recordWhere,
  requireOrganizationWide,
  validateBranch,
} from '../security/authorization';
import { RequirePermissions } from '../security/permissions.decorator';
import type { AuthenticatedRequest } from '../security/request-context';
import { decimal, money } from './decimal';
import { documentBrand, DOCUMENT_TEMPLATES, template, validLogo } from './document-templates';
import { cancellationKey, postStockMovement } from './inventory.controller';

class BusinessDto {
  @IsIn(Object.keys(BUSINESS_PROFILES)) industry!: string;
  @IsIn(['en', 'fr']) language!: string;
  @IsIn(['A4', 'A5', 'receipt', 'thermal']) format!: string;
  @IsObject() branding!: Record<string, unknown>;
}
class CancelDto {
  @IsString() @MinLength(5) @MaxLength(500) reason!: string;
}
class LineDto {
  @IsOptional() @IsUUID() inventoryItemId?: string;
  @IsString() @MinLength(1) @MaxLength(300) description!: string;
  @IsString() @MaxLength(30) unit!: string;
  @IsString() quantity!: string;
  @IsString() unitPrice!: string;
  @IsOptional() @IsString() discount?: string;
}
export class SaleDto {
  @IsUUID() requestId!: string;
  @IsUUID() customerId!: string;
  @IsOptional() @IsUUID() branchId?: string;
  @IsIn(['USD', 'EUR', 'GNF']) currency!: string;
  @IsString() taxRate!: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) @IsDateString({ strict: true }) dueAt?: string;
  @IsIn(['invoice', 'shipping_invoice']) kind!: string;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => LineDto)
  items!: LineDto[];
}
export function priceSale(body: Pick<SaleDto, 'currency' | 'taxRate' | 'items'>) {
  const round = (d: Prisma.Decimal) =>
    d.toDecimalPlaces(body.currency === 'GNF' ? 0 : 2, Prisma.Decimal.ROUND_HALF_UP);
  const rate = decimal(body.taxRate, 2);
  if (rate.gt(100)) throw new BadRequestException('Tax rate must be between 0 and 100');
  const items = body.items.map((i) => {
    if (!i.description.trim()) throw new BadRequestException('Description is required');
    const quantity = decimal(i.quantity, 4, true),
      unitPrice = money(i.unitPrice, body.currency),
      discount = money(i.discount ?? '0', body.currency);
    const gross = round(quantity.mul(unitPrice));
    if (discount.gt(gross)) throw new BadRequestException('Discount exceeds line amount');
    return {
      ...(i.inventoryItemId ? { inventoryItemId: i.inventoryItemId } : {}),
      description: i.description.trim(),
      unit: i.unit.trim(),
      quantity: quantity.toFixed(),
      unitPrice: unitPrice.toFixed(),
      discount: discount.toFixed(),
      lineTotal: gross.sub(discount).toFixed(),
    };
  });
  const subtotal = items.reduce((sum, i) => sum.add(i.lineTotal), new Prisma.Decimal(0));
  const tax = round(subtotal.mul(rate).div(100)),
    total = money(subtotal.add(tax).toFixed(), body.currency, true);
  return {
    items,
    subtotal: subtotal.toFixed(),
    tax: tax.toFixed(),
    total: total.toFixed(),
    taxRate: rate.toFixed(),
  };
}

@Controller('commercial')
export class CommercialController {
  constructor(private readonly db: DatabaseService) {}

  @Get('configuration')
  async configuration(@Req() req: AuthenticatedRequest) {
    const org = await this.db.organization.findUniqueOrThrow({
      where: { id: req.auth.organizationId },
    });
    const subscription = await this.db.subscription.findFirst({
      where: { organizationId: org.id },
      orderBy: { createdAt: 'desc' },
      include: { plan: true },
    });
    return {
      // The identity is then edited in Document Studio and shown read-only here.
      brandManaged: !!(await this.db.brandProfile.findFirst({
        where: { organizationId: org.id, branchId: null },
        select: { id: true },
      })),
      business: jsonObject(org.settings).business ?? {
        industry: 'general',
        language: 'fr',
        format: 'A4',
      },
      brand: documentBrand(org),
      profiles: BUSINESS_PROFILES,
      templates: DOCUMENT_TEMPLATES,
      entitlements: assignedEntitlements(subscription),
      readOnly: subscriptionReadOnly(subscription),
    };
  }

  @RequirePermissions('settings.manage')
  @Put('configuration')
  configure(@Body() body: BusinessDto, @Req() req: AuthenticatedRequest) {
    requireOrganizationWide(req.auth);
    const allowed = new Set([
      'logo',
      'address',
      'phone',
      'email',
      'nif',
      'rccm',
      'color',
      'terms',
      'paymentInstructions',
    ]);
    if (
      Object.entries(body.branding).some(
        ([k, v]) =>
          !allowed.has(k) ||
          typeof v !== 'string' ||
          (k === 'logo' ? v !== '' && !validLogo(v) : v.length > 4000),
      )
    )
      throw new BadRequestException('Invalid branding fields');
    if (body.branding.color && !/^#[0-9a-f]{6}$/i.test(String(body.branding.color)))
      throw new BadRequestException('Invalid brand color');
    return serializable(this.db, async (tx) => {
      const org = await tx.organization.findUniqueOrThrow({
        where: { id: req.auth.organizationId },
      });
      const saved = jsonObject(jsonObject(jsonObject(org.settings).business).branding);
      const managed = await tx.brandProfile.findFirst({
        where: { organizationId: org.id, branchId: null },
      });
      if (
        managed &&
        Object.entries(body.branding).some(([k, v]) => String(saved[k] ?? '') !== String(v))
      )
        throw new ConflictException('Edit the company identity in Document Studio');
      await tx.organization.update({
        where: { id: org.id },
        data: {
          settings: {
            ...jsonObject(org.settings),
            business: managed ? { ...body, branding: saved } : body,
          } as unknown as Prisma.InputJsonValue,
        },
      });
      await tx.auditLog.create({
        data: {
          organizationId: org.id,
          userId: req.auth.userId,
          action: 'business.configured',
          resource: 'organization',
          resourceId: org.id,
        },
      });
      return { saved: true };
    });
  }

  @RequirePermissions('documents.view')
  @Get('stationery')
  async stationery(
    @Query('kind') kind = 'invoice',
    @Query('language') language = 'fr',
    @Query('format') format = 'A4',
    @Req() req: AuthenticatedRequest,
  ) {
    const definition = template(kind, language, format);
    const org = await this.db.organization.findUniqueOrThrow({
      where: { id: req.auth.organizationId },
    });
    return { ...definition, blank: true, brand: documentBrand(org) };
  }

  @RequirePermissions('invoices.create', 'invoices.issue')
  @Post('invoices')
  async issue(@Body() body: SaleDto, @Req() req: AuthenticatedRequest) {
    const priced = priceSale(body);
    const request = JSON.stringify({
      customerId: body.customerId,
      branchId: body.branchId ?? null,
      currency: body.currency,
      kind: body.kind,
      dueAt: body.dueAt ?? null,
      ...priced,
    });
    const execute = () =>
      serializable(this.db, async (tx) => {
        // A sequence row also supplies a tenant-unique idempotency reservation.
        const key = `sale-request:${body.requestId}`;
        const existing = await tx.invoice.findFirst({
          where: {
            organizationId: req.auth.organizationId,
            data: { path: ['requestId'], equals: body.requestId },
          },
        });
        if (existing) {
          const visible = await tx.invoice.findFirst({
            where: { AND: [financialWhere(req.auth), { id: existing.id }] },
          });
          if (!visible || jsonObject(existing.data).request !== request)
            throw new ConflictException('Request ID already used');
          return { id: existing.id, number: existing.number };
        }
        await tx.numberSequence.create({ data: { organizationId: req.auth.organizationId, key } });
        const customer = await tx.businessRecord.findFirst({
          where: { AND: [recordWhere(req.auth, 'customers'), { id: body.customerId }] },
        });
        if (!customer || customer.branchId !== (body.branchId ?? null))
          throw new BadRequestException('Invalid customer or branch');
        await validateBranch(tx, req.auth, body.branchId);
        for (const line of priced.items) {
          if (!line.inventoryItemId) continue;
          const item = await tx.inventoryItem.findFirst({
            where: {
              AND: [inventoryWhere(req.auth), { id: line.inventoryItemId, status: 'ACTIVE' }],
            },
          });
          if (
            !item ||
            item.branchId !== (body.branchId ?? null) ||
            item.currency !== body.currency ||
            item.unit !== line.unit
          )
            throw new BadRequestException(
              'Stock item must match the invoice branch, currency and unit',
            );
        }
        const org = await tx.organization.findUniqueOrThrow({
          where: { id: req.auth.organizationId },
        });
        const business = jsonObject(jsonObject(org.settings).business);
        const definition = template(
          body.kind,
          String(business.language ?? 'fr'),
          String(business.format ?? 'A4'),
        );
        const number = await documentNumber(tx, org, 'invoice', body.branchId, () =>
          nextNumber(tx, org.id, 'invoices'),
        );
        const document = {
          ...definition,
          blank: false,
          number,
          issuedAt: new Date().toISOString(),
          issuedDate: new Intl.DateTimeFormat('en-CA', { timeZone: org.timezone }).format(
            new Date(),
          ),
          brand: documentBrand(org),
          customer: {
            name: customer.name,
            ...Object.fromEntries(
              Object.entries(jsonObject(customer.data)).filter(
                ([k, v]) => ['address', 'phone', 'email'].includes(k) && typeof v === 'string',
              ),
            ),
          },
          currency: body.currency,
          dueAt: body.dueAt ?? null,
          ...priced,
        };
        const invoice = await tx.invoice.create({
          data: {
            organizationId: org.id,
            branchId: body.branchId,
            customerId: customer.id,
            createdBy: req.auth.userId,
            number,
            currency: body.currency,
            subtotal: priced.subtotal,
            tax: priced.tax,
            total: priced.total,
            dueAt: body.dueAt ? new Date(body.dueAt) : null,
            status: 'ISSUED',
            data: { requestId: body.requestId, request, document },
          },
        });
        const quantities = new Map<string, Prisma.Decimal>();
        for (const line of priced.items)
          if (line.inventoryItemId)
            quantities.set(
              line.inventoryItemId,
              (quantities.get(line.inventoryItemId) ?? new Prisma.Decimal(0)).add(line.quantity),
            );
        for (const [itemId, quantity] of [...quantities].sort(([a], [b]) => a.localeCompare(b)))
          await postStockMovement(tx, req, itemId, {
            type: 'SALE',
            quantity: quantity.toFixed(),
            idempotencyKey: invoice.id,
            referenceType: 'invoice',
            referenceId: invoice.id,
            notes: `Invoice sale ${invoice.number}`,
          });
        await tx.auditLog.create({
          data: {
            organizationId: org.id,
            userId: req.auth.userId,
            action: 'invoice.issued',
            resource: 'invoice',
            resourceId: invoice.id,
          },
        });
        return { id: invoice.id, number: invoice.number };
      });
    try {
      return await execute();
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') return execute();
      throw e;
    }
  }

  /**
   * Corrects a mistake before any money is attached: the invoice keeps its number and
   * content, stops being owed, and the goods it took from stock come back.
   */
  @RequirePermissions('invoices.view', 'invoices.cancel')
  @Post('invoices/:id/cancel')
  cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: CancelDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return serializable(this.db, async (tx) => {
      const invoice = await tx.invoice.findFirst({
        where: { AND: [financialWhere(req.auth), { id }] },
        include: {
          allocations: {
            where: { payment: { status: { in: ['PENDING_VERIFICATION', 'VERIFIED'] } } },
            select: { id: true },
          },
        },
      });
      if (!invoice) throw new NotFoundException('Invoice not found');
      if (invoice.status === 'CANCELLED')
        return { id, number: invoice.number, status: invoice.status };
      if (!invoice.paid.isZero() || invoice.allocations.length)
        throw new BadRequestException('An invoice with a recorded payment cannot be cancelled');
      const official = await tx.issuedDocument.findFirst({
        where: {
          organizationId: req.auth.organizationId,
          kind: 'invoice',
          sourceId: id,
          status: 'ISSUED',
        },
        select: { id: true },
      });
      if (official)
        throw new BadRequestException('Void the official document before cancelling this invoice');
      await tx.invoice.update({ where: { id }, data: { status: 'CANCELLED' } });
      const items = jsonObject(jsonObject(invoice.data).document).items;
      const quantities = new Map<string, Prisma.Decimal>();
      for (const line of Array.isArray(items) ? items.map(jsonObject) : [])
        if (typeof line.inventoryItemId === 'string')
          quantities.set(
            line.inventoryItemId,
            (quantities.get(line.inventoryItemId) ?? new Prisma.Decimal(0)).add(
              String(line.quantity),
            ),
          );
      for (const [itemId, quantity] of [...quantities].sort(([a], [b]) => a.localeCompare(b)))
        await postStockMovement(tx, req, itemId, {
          type: 'RETURN',
          quantity: quantity.toFixed(),
          idempotencyKey: cancellationKey(id),
          referenceType: 'invoice',
          referenceId: id,
          notes: `Invoice cancelled ${invoice.number}`,
        });
      // Links already sent would keep showing an amount that is no longer due.
      await tx.documentShare.updateMany({
        where: {
          organizationId: req.auth.organizationId,
          kind: 'invoice',
          resourceId: id,
          revokedAt: null,
        },
        data: { revokedAt: new Date() },
      });
      await tx.auditLog.create({
        data: {
          organizationId: req.auth.organizationId,
          userId: req.auth.userId,
          action: 'invoice.cancelled',
          resource: 'invoice',
          resourceId: id,
          metadata: { reason: body.reason.trim() },
        },
      });
      return { id, number: invoice.number, status: 'CANCELLED' };
    });
  }

  @RequirePermissions('invoices.view')
  @Get('invoices/:id/document')
  async invoiceDocument(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    const row = await this.db.invoice.findFirst({
      where: { AND: [financialWhere(req.auth), { id }] },
    });
    if (!row || !jsonObject(row.data).document)
      throw new NotFoundException('Issued document not found');
    return {
      ...jsonObject(jsonObject(row.data).document),
      customerId: row.customerId,
      branchId: row.branchId,
      paid: row.paid.toFixed(),
      outstanding: row.status === 'CANCELLED' ? '0' : row.total.sub(row.paid).toFixed(),
      status: row.status,
    };
  }

  @RequirePermissions('invoices.create', 'invoices.issue', 'quotations.view')
  @Post('quotations/:id/invoice')
  async convert(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    const quote = await this.db.businessRecord.findFirst({
      where: { AND: [recordWhere(req.auth, 'quotations'), { id, status: 'APPROVED' }] },
    });
    if (!quote) throw new NotFoundException('Accepted quotation not found');
    const data = jsonObject(quote.data);
    if (!Array.isArray(data.items) || !data.items.length)
      throw new BadRequestException('Quotation has no itemized pricing');
    return this.issue(
      {
        requestId: quote.id,
        customerId: String(data.customerId),
        branchId: quote.branchId ?? undefined,
        currency: String(data.currency),
        taxRate: String(data.taxRate),
        kind: 'invoice',
        items: data.items.map((raw) => {
          const item = jsonObject(raw);
          if (
            typeof item.description !== 'string' ||
            typeof item.quantity !== 'string' ||
            typeof item.unitPrice !== 'string'
          )
            throw new BadRequestException('Invalid historical quotation lines');
          return {
            description: item.description,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            unit: 'piece',
            discount: '0',
          };
        }),
      },
      req,
    );
  }
}
