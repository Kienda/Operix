import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsEnum, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { type InventoryItem, MovementType, Prisma } from '@operix/database';
import { DatabaseService } from '../platform/database.module';
import { serializable } from '../platform/transaction';
import type { AuthContext, AuthenticatedRequest } from '../security/request-context';
import {
  can,
  inventoryWhere,
  financialWhere,
  jsonObject,
  requirePermissions,
  requireRecordReference,
  validateBranch,
} from '../security/authorization';
import { RequirePermissions } from '../security/permissions.decorator';
import { decimal, DecimalInput, money } from './decimal';

class ItemDto {
  @IsString() @MinLength(1) code!: string;
  @IsString() @MinLength(1) name!: string;
  @IsString() category!: string;
  @IsString() unit!: string;
  @IsIn(['USD', 'EUR', 'GNF']) currency!: string;
  @IsOptional() @IsUUID() branchId?: string;
  @IsOptional() @DecimalInput(4) minimumStock?: string | number;
  @IsOptional() @DecimalInput(2) cost?: string | number;
  @IsOptional() @DecimalInput(2) salePrice?: string | number;
}
/** Quantity changes only through movements; code, unit, currency and branch identify the item. */
class ItemUpdateDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(200) name?: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(100) category?: string;
  @IsOptional() @DecimalInput(4) minimumStock?: string | number;
  @IsOptional() @DecimalInput(2) cost?: string | number;
  @IsOptional() @DecimalInput(2) salePrice?: string | number;
  @IsOptional() @IsIn(['ACTIVE', 'INACTIVE']) status?: string;
}
class MovementDto {
  @IsEnum(MovementType) type!: MovementType;
  @DecimalInput(4, true, true) quantity!: string | number;
  @IsUUID() idempotencyKey!: string;
  @IsOptional() @IsString() @MaxLength(2000) notes?: string;
  @IsOptional() @IsString() referenceType?: string;
  @IsOptional() @IsUUID() referenceId?: string;
}
const additions = new Set<MovementType>(['INITIAL', 'PURCHASE_RECEIPT', 'RETURN', 'ADJUSTMENT']);
const movementPermissions: Partial<Record<MovementType, string>> = {
  INITIAL: 'inventory.receive',
  PURCHASE_RECEIPT: 'inventory.receive',
  RETURN: 'inventory.return',
  ISSUE: 'inventory.issue',
  SALE: 'inventory.issue',
  DAMAGE: 'inventory.adjust',
  WASTE: 'waste.report',
  EXPIRATION: 'inventory.adjust',
  ADJUSTMENT: 'inventory.adjust',
};
const referenceModules: Record<string, string> = {
  project: 'projects',
  'purchase-order': 'purchase-orders',
  'work-order': 'work-orders',
};
/** The key that ties a cancelled invoice to its one stock return; not a UUID, so never accepted over HTTP. */
export const cancellationKey = (invoiceId: string) => `cancel:${invoiceId}`;

/** The selling price is a plain field for clients; the purchase cost needs its own permission. */
function present(ctx: AuthContext, { metadata, cost, ...item }: InventoryItem) {
  return {
    ...item,
    ...(can(ctx, 'inventory.view_costs') ? { cost } : {}),
    salePrice: jsonObject(metadata).salePrice ?? null,
  };
}

@ApiTags('Inventory')
@Controller('inventory')
export class InventoryController {
  constructor(private readonly db: DatabaseService) {}

  @RequirePermissions('inventory.view')
  @Get('items/:id/movements')
  async movements(@Param('id', ParseUUIDPipe) id: string, @Req() r: AuthenticatedRequest) {
    const item = await this.db.inventoryItem.findFirst({
      where: { AND: [inventoryWhere(r.auth), { id }] },
    });
    if (!item) throw new NotFoundException('Inventory item not found');
    return this.db.inventoryMovement.findMany({
      where: { organizationId: r.auth.organizationId, itemId: id },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 100,
    });
  }

  @RequirePermissions('inventory.view')
  @Get('items')
  async list(@Req() r: AuthenticatedRequest, @Query('lowStock') low?: string) {
    const items = await this.db.inventoryItem.findMany({
      where: {
        ...inventoryWhere(r.auth),
        ...(low === 'true' ? { quantity: { lte: this.db.inventoryItem.fields.minimumStock } } : {}),
      },
      orderBy: { name: 'asc' },
    });
    return items.map((item) => present(r.auth, item));
  }

  @RequirePermissions('inventory.receive')
  @Post('items')
  create(@Body() { salePrice, ...b }: ItemDto, @Req() r: AuthenticatedRequest) {
    if (['self', 'assigned', 'customer'].includes(r.auth.dataScope))
      throw new BadRequestException('Inventory requires an organization or branch scope');
    return serializable(this.db, async (tx) => {
      await validateBranch(tx, r.auth, b.branchId);
      const item = await tx.inventoryItem.create({
        data: {
          ...b,
          ...(salePrice === undefined
            ? {}
            : { metadata: { salePrice: money(salePrice, b.currency).toFixed() } }),
          minimumStock: decimal(b.minimumStock ?? 0, 4),
          cost: money(b.cost ?? 0, b.currency),
          organizationId: r.auth.organizationId,
          quantity: 0,
          openingQuantity: 0,
        },
      });
      return present(r.auth, item);
    });
  }

  @RequirePermissions('inventory.view', 'inventory.receive')
  @Patch('items/:id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: ItemUpdateDto,
    @Req() r: AuthenticatedRequest,
  ) {
    if (b.cost !== undefined) requirePermissions(r.auth, 'inventory.view_costs');
    return serializable(this.db, async (tx) => {
      const item = await tx.inventoryItem.findFirst({
        where: { AND: [inventoryWhere(r.auth), { id }] },
      });
      if (!item) throw new NotFoundException('Inventory item not found');
      const updated = await tx.inventoryItem.update({
        where: { id },
        data: {
          name: b.name?.trim(),
          category: b.category?.trim(),
          status: b.status,
          ...(b.minimumStock === undefined ? {} : { minimumStock: decimal(b.minimumStock, 4) }),
          ...(b.cost === undefined ? {} : { cost: money(b.cost, item.currency) }),
          ...(b.salePrice === undefined
            ? {}
            : {
                metadata: {
                  ...jsonObject(item.metadata),
                  salePrice: money(b.salePrice, item.currency).toFixed(),
                } as Prisma.InputJsonValue,
              }),
        },
      });
      return present(r.auth, updated);
    });
  }

  @Post('items/:id/movements')
  async move(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: MovementDto,
    @Req() r: AuthenticatedRequest,
  ) {
    if (b.type === 'PURCHASE_RECEIPT' && b.referenceType === 'purchase-order') {
      requirePermissions(r.auth, 'inventory.receive');
      throw new BadRequestException(
        'Receive a purchase order through its dedicated receiving command',
      );
    }
    const execute = () => serializable(this.db, (tx) => postStockMovement(tx, r, id, b));
    try {
      return await execute();
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') return execute();
      throw e;
    }
  }
}

/** Shared atomic posting path; procurement uses the same permission, reconciliation and balance checks. */
export async function postStockMovement(
  tx: Prisma.TransactionClient,
  r: AuthenticatedRequest,
  id: string,
  b: MovementDto,
) {
  if (b.type === 'TRANSFER' || b.type === 'RESERVATION')
    throw new BadRequestException(
      'This movement requires a dedicated paired-transfer or reservation workflow',
    );
  const permission = movementPermissions[b.type];
  if (!permission) throw new BadRequestException('Unsupported movement');
  requirePermissions(r.auth, permission);
  const quantity = decimal(b.quantity, 4, true, b.type === 'ADJUSTMENT');
  if (b.type === 'ADJUSTMENT' && (!b.notes || b.notes.trim().length < 10))
    throw new BadRequestException('An adjustment requires a meaningful reason');
  if (
    !!b.referenceType !== !!b.referenceId ||
    (b.referenceType && b.referenceType !== 'invoice' && !referenceModules[b.referenceType])
  )
    throw new BadRequestException('Invalid stock reference type/id');

  const item = await tx.inventoryItem.findFirst({
    where: { AND: [inventoryWhere(r.auth), { id }] },
  });
  if (!item) throw new NotFoundException('Inventory item not found');
  if (b.referenceId && b.referenceType === 'invoice') {
    // Goods leave with an issued invoice and come back only when it is cancelled.
    const returned = b.type === 'RETURN';
    const invoice = await tx.invoice.findFirst({
      where: {
        AND: [
          financialWhere(r.auth),
          {
            id: b.referenceId,
            status: { in: returned ? ['CANCELLED'] : ['ISSUED', 'PARTIAL', 'PAID'] },
          },
        ],
      },
    });
    const document = jsonObject(jsonObject(invoice?.data).document);
    const items = Array.isArray(document.items) ? document.items : [];
    const expected = items.reduce<Prisma.Decimal>((sum, raw) => {
      const line = jsonObject(raw);
      return line.inventoryItemId === id ? sum.add(decimal(line.quantity, 4, true)) : sum;
    }, new Prisma.Decimal(0));
    if (
      !invoice ||
      invoice.branchId !== item.branchId ||
      !(returned || b.type === 'SALE') ||
      b.idempotencyKey !== (returned ? cancellationKey(invoice.id) : invoice.id) ||
      !expected.equals(quantity) ||
      expected.isZero()
    )
      throw new BadRequestException(
        'Invoice stock movement must match its issued lines and stable source key',
      );
  } else if (b.referenceId) {
    const reference = await requireRecordReference(
      tx,
      r.auth,
      referenceModules[b.referenceType!],
      b.referenceId,
    );
    if (reference.branchId !== item.branchId)
      throw new BadRequestException('Stock reference belongs to another branch');
  }
  const existing = await tx.inventoryMovement.findUnique({
    where: {
      organizationId_itemId_idempotencyKey: {
        organizationId: r.auth.organizationId,
        itemId: id,
        idempotencyKey: b.idempotencyKey,
      },
    },
  });
  if (existing) {
    if (
      existing.type !== b.type ||
      !existing.quantity.equals(quantity) ||
      existing.referenceId !== (b.referenceId ?? null) ||
      existing.referenceType !== (b.referenceType ?? null) ||
      existing.notes !== (b.notes ?? null)
    )
      throw new ConflictException('Idempotency key already used for another movement');
    return existing;
  }
  const history = await tx.inventoryMovement.groupBy({
    by: ['type'],
    where: { organizationId: r.auth.organizationId, itemId: id },
    _sum: { quantity: true },
    _count: true,
  });
  if (history.some((m) => m.type === 'TRANSFER' || m.type === 'RESERVATION'))
    throw new ConflictException('Legacy movements require reconciliation');
  const authoritative = history.reduce(
    (sum, m) =>
      additions.has(m.type) ? sum.add(m._sum.quantity ?? 0) : sum.sub(m._sum.quantity ?? 0),
    item.openingQuantity,
  );
  if (!authoritative.equals(item.quantity))
    throw new ConflictException('Stock balance requires reconciliation before posting');
  if (
    b.type === 'INITIAL' &&
    (history.length || !item.quantity.isZero() || !item.openingQuantity.isZero())
  )
    throw new BadRequestException('Opening stock has already been established');
  const delta = additions.has(b.type) ? quantity : quantity.negated();
  const next = authoritative.add(delta);
  if (next.lt(item.reserved)) throw new BadRequestException('Insufficient available inventory');
  decimal(next.toFixed(), 4);
  await tx.inventoryItem.update({ where: { id }, data: { quantity: next } });
  return tx.inventoryMovement.create({
    data: {
      organizationId: r.auth.organizationId,
      itemId: id,
      type: b.type,
      quantity,
      balanceAfter: next,
      idempotencyKey: b.idempotencyKey,
      referenceType: b.referenceType,
      referenceId: b.referenceId,
      notes: b.notes,
      createdBy: r.auth.userId,
    },
  });
}
