import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  BadRequestException,
} from '@nestjs/common';
import { IsIn, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { createHash, randomBytes } from 'node:crypto';
import { Prisma, type DocumentShare } from '@operix/database';
import { DatabaseService } from '../platform/database.module';
import { serializable } from '../platform/transaction';
import { config } from '../platform/config';
import { RequirePermissions } from '../security/permissions.decorator';
import { DocumentSecurity, Public } from '../security/public.decorator';
import { RateLimit } from '../security/rate-limit';
import { Req, Res } from '@nestjs/common';
import type { Response } from 'express';
import {
  financialWhere,
  jsonObject,
  recordWhere,
  requirePermissions,
} from '../security/authorization';
import type { AuthContext, AuthenticatedRequest } from '../security/request-context';
import { documentBrand, template } from './document-templates';
import { IssueService } from '../documents/issue.service';
import { sendFile } from '../documents/studio.controller';

const KINDS = [
  'invoice',
  'payment_receipt',
  'subscription_invoice',
  'subscription_receipt',
  'issued_document',
] as const;
class ShareDto {
  @IsIn(KINDS) kind!: (typeof KINDS)[number];
  @IsUUID() resourceId!: string;
  @IsOptional() @IsUUID() recipientUserId?: string;
  @IsIn(['RECIPIENT', 'LINK']) visibility!: 'RECIPIENT' | 'LINK';
  @IsInt() @Min(1) @Max(168) expiresHours!: number;
}
/** Export only presentation fields; omit evidence, allocation and internal identifiers. */
function presentation(raw: unknown) {
  const source = jsonObject(raw),
    keys = [
      'version',
      'kind',
      'language',
      'format',
      'title',
      'blank',
      'number',
      'issuedAt',
      'issuedDate',
      'brand',
      'customer',
      'currency',
      'total',
      'subtotal',
      'tax',
      'taxRate',
      'paid',
      'outstanding',
      'method',
      'reference',
      'dueAt',
    ];
  const safe: Record<string, Prisma.InputJsonValue> = {};
  for (const key of keys)
    if (source[key] !== undefined) safe[key] = source[key] as Prisma.InputJsonValue;
  if (Array.isArray(source.items))
    safe.items = source.items.map((raw) => {
      const row = jsonObject(raw);
      return Object.fromEntries(
        ['description', 'unit', 'quantity', 'unitPrice', 'discount', 'lineTotal']
          .filter((k) => row[k] !== undefined)
          .map((k) => [k, row[k]]),
      ) as Prisma.InputJsonObject;
    });
  return safe;
}
@Controller('commercial')
export class DocumentAccessController {
  constructor(
    private readonly db: DatabaseService,
    private readonly issuing: IssueService,
  ) {}
  private async source(
    tx: Prisma.TransactionClient,
    ctx: AuthContext,
    kind: (typeof KINDS)[number],
    id: string,
  ) {
    if (kind === 'invoice') {
      requirePermissions(ctx, 'invoices.view');
      const row = await tx.invoice.findFirst({
        where: {
          AND: [financialWhere(ctx), { id, status: { in: ['ISSUED', 'PARTIAL', 'PAID'] } }],
        },
      });
      if (!row || !jsonObject(row.data).document)
        throw new NotFoundException('Issued invoice not found');
      return presentation({
        ...jsonObject(jsonObject(row.data).document),
        paid: row.paid.toFixed(),
        outstanding: row.total.sub(row.paid).toFixed(),
      });
    }
    if (kind === 'payment_receipt') {
      requirePermissions(ctx, 'receipts.view');
      const row = await tx.payment.findFirst({
        where: { AND: [financialWhere(ctx), { id, status: 'VERIFIED' }] },
      });
      if (!row || !jsonObject(row.data).receipt)
        throw new NotFoundException('Issued receipt not found');
      return presentation(jsonObject(row.data).receipt);
    }
    if (kind === 'issued_document') {
      const row = await this.issuing.find(tx, ctx, id);
      return {
        studio: true,
        kind: row.kind,
        language: row.language,
        number: row.number,
        revision: row.revision,
        customer: row.customerName,
        currency: row.currency,
        total: row.total.toFixed(),
        issuedAt: row.createdAt.toISOString(),
      };
    }
    requirePermissions(ctx, 'billing.view');
    if (kind === 'subscription_invoice') {
      const row = await tx.subscriptionInvoice.findFirst({
        where: { id, organizationId: ctx.organizationId },
      });
      if (!row) throw new NotFoundException('Subscription invoice not found');
      return presentation(row.snapshot);
    }
    const row = await tx.subscriptionPayment.findFirst({
      where: { id, organizationId: ctx.organizationId },
    });
    if (!row || (!row.receiptSnapshot && !row.collectionSnapshot))
      throw new NotFoundException('Subscription receipt not found');
    return presentation(row.receiptSnapshot ?? row.collectionSnapshot);
  }
  @RequirePermissions('documents.share')
  @Get('share-recipients')
  async recipients(@Req() req: AuthenticatedRequest) {
    const rows = await this.db.organizationUser.findMany({
      where: {
        organizationId: req.auth.organizationId,
        status: 'ACTIVE',
        user: { status: 'ACTIVE' },
        ...(req.auth.branchIds.length
          ? {
              OR: [
                { branchIds: { hasSome: req.auth.branchIds } },
                { branchIds: { isEmpty: true } },
              ],
            }
          : {}),
      },
      select: { user: { select: { id: true, firstName: true, lastName: true } } },
      take: 200,
    });
    return rows.map((r) => ({ userId: r.user.id, name: `${r.user.firstName} ${r.user.lastName}` }));
  }
  @RequirePermissions('documents.share')
  @Post('shares')
  create(@Body() body: ShareDto, @Req() req: AuthenticatedRequest) {
    const token = randomBytes(32).toString('base64url');
    return serializable(this.db, async (tx) => {
      const snapshot = await this.source(tx, req.auth, body.kind, body.resourceId);
      if (body.visibility === 'LINK') {
        if (
          !['invoice', 'payment_receipt', 'issued_document'].includes(body.kind) ||
          body.recipientUserId
        )
          throw new BadRequestException(
            'Public sharing is only available for business invoices and verified business-payment receipts',
          );
      } else {
        const recipient =
          body.recipientUserId &&
          (await tx.organizationUser.findFirst({
            where: {
              organizationId: req.auth.organizationId,
              userId: body.recipientUserId,
              status: 'ACTIVE',
              user: { status: 'ACTIVE' },
            },
          }));
        if (!recipient) throw new BadRequestException('Select an active colleague in this company');
      }
      const row = await tx.documentShare.create({
        data: {
          organizationId: req.auth.organizationId,
          kind: body.kind,
          resourceId: body.resourceId,
          visibility: body.visibility,
          recipientUserId: body.recipientUserId,
          tokenHash: createHash('sha256').update(token).digest('hex'),
          snapshot,
          expiresAt: new Date(Date.now() + body.expiresHours * 3600000),
          createdBy: req.auth.userId,
        },
      });
      await tx.auditLog.create({
        data: {
          organizationId: req.auth.organizationId,
          userId: req.auth.userId,
          action: 'DOCUMENT_SHARE_CREATED',
          resource: 'document-share',
          resourceId: row.id,
          metadata: {
            kind: body.kind,
            visibility: body.visibility,
            recipientUserId: body.recipientUserId ?? null,
            expiresAt: row.expiresAt.toISOString(),
          },
        },
      });
      return {
        id: row.id,
        expiresAt: row.expiresAt,
        shareUrl: `${config().appUrl}/#/shared-document?access=${body.visibility === 'LINK' ? 'link' : 'recipient'}&token=${token}`,
      };
    });
  }
  @RequirePermissions('documents.view')
  @Get('shares')
  list(@Req() req: AuthenticatedRequest) {
    return this.db.documentShare.findMany({
      where: { organizationId: req.auth.organizationId, createdBy: req.auth.userId },
      take: 100,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        kind: true,
        resourceId: true,
        visibility: true,
        createdAt: true,
        expiresAt: true,
        revokedAt: true,
      },
    });
  }
  @DocumentSecurity()
  @RequirePermissions('documents.view')
  @Post('shares/:id/revoke')
  revoke(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    return serializable(this.db, async (tx) => {
      const row = await tx.documentShare.findFirst({
        where: { id, organizationId: req.auth.organizationId, createdBy: req.auth.userId },
      });
      if (!row) throw new NotFoundException('Share not found');
      if (row.revokedAt) return { id: row.id, revokedAt: row.revokedAt };
      const revoked = await tx.documentShare.update({
        where: { id },
        data: { revokedAt: new Date() },
      });
      await tx.auditLog.create({
        data: {
          organizationId: req.auth.organizationId,
          userId: req.auth.userId,
          action: 'DOCUMENT_SHARE_REVOKED',
          resource: 'document-share',
          resourceId: id,
        },
      });
      return { id: revoked.id, revokedAt: revoked.revokedAt };
    });
  }
  private async recipientShare(token: string, ctx: AuthContext) {
    const row = await this.byToken(token, {
      organizationId: ctx.organizationId,
      visibility: 'RECIPIENT',
      OR: [{ createdBy: ctx.userId }, { recipientUserId: ctx.userId }],
    });
    await this.source(this.db, ctx, row.kind as (typeof KINDS)[number], row.resourceId);
    return row;
  }
  private publicShare(token: string) {
    return this.byToken(token, {
      visibility: 'LINK',
      kind: { in: ['invoice', 'payment_receipt', 'issued_document'] },
    });
  }
  private async byToken(token: string, where: Prisma.DocumentShareWhereInput) {
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token))
      throw new NotFoundException('Shared document not found');
    const row = await this.db.documentShare.findFirst({
      where: {
        AND: [where],
        tokenHash: createHash('sha256').update(token).digest('hex'),
        expiresAt: { gt: new Date() },
        revokedAt: null,
      },
    });
    if (!row) throw new NotFoundException('Shared document not found');
    return row;
  }
  /** The share grants this one document only; its current void status is always shown. */
  private issuedRow(share: DocumentShare) {
    if (share.kind !== 'issued_document') throw new NotFoundException('Shared document not found');
    return this.db.issuedDocument.findFirstOrThrow({
      where: { id: share.resourceId, organizationId: share.organizationId },
    });
  }
  private async content(share: DocumentShare) {
    const shared = { document: share.snapshot, expiresAt: share.expiresAt };
    if (share.kind !== 'issued_document') return shared;
    const row = await this.issuedRow(share);
    return { ...shared, status: row.status, ...(await this.issuing.open(row)) };
  }
  private async sendPdf(share: DocumentShare, res: Response) {
    const { pdf, filename } = await this.issuing.pdf(await this.issuedRow(share));
    sendFile(res, { bytes: pdf, mimeType: 'application/pdf', filename });
  }
  @RequirePermissions('documents.view')
  @Header('Cache-Control', 'private, no-store')
  @Get('shared')
  async shared(@Headers('x-document-share-token') token: string, @Req() req: AuthenticatedRequest) {
    return this.content(await this.recipientShare(token, req.auth));
  }
  @RequirePermissions('documents.view')
  @Get('shared/pdf')
  async sharedPdf(
    @Headers('x-document-share-token') token: string,
    @Req() req: AuthenticatedRequest,
    @Res() res: Response,
  ) {
    await this.sendPdf(await this.recipientShare(token, req.auth), res);
  }
  /** User-authorized public links: issued business documents and verified receipts only. */
  @Public()
  @RateLimit('shared-business-invoice-receipt')
  @Header('Cache-Control', 'private, no-store')
  @Header('Referrer-Policy', 'no-referrer')
  @Get('shared-link')
  async external(@Headers('x-document-share-token') token: string) {
    return this.content(await this.publicShare(token));
  }
  @Public()
  @RateLimit('shared-business-invoice-receipt')
  @Header('Referrer-Policy', 'no-referrer')
  @Get('shared-link/pdf')
  async externalPdf(@Headers('x-document-share-token') token: string, @Res() res: Response) {
    await this.sendPdf(await this.publicShare(token), res);
  }
  @RequirePermissions(
    'customers.view_financials',
    'invoices.view',
    'payments.view',
    'balances.view',
  )
  @Get('customers/:id/statement')
  async statement(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('currency') currency: string,
    @Req() req: AuthenticatedRequest,
  ) {
    if (!['GNF', 'USD', 'EUR'].includes(currency))
      throw new BadRequestException('Select one supported currency');
    return this.db.$transaction(
      async (tx) => {
        const customer = await tx.businessRecord.findFirst({
          where: { AND: [recordWhere(req.auth, 'customers'), { id }] },
        });
        if (!customer) throw new NotFoundException('Customer not found');
        const where = {
          AND: [
            financialWhere(req.auth),
            { customerId: id, currency, status: { in: ['ISSUED', 'PARTIAL', 'PAID'] } },
          ],
        };
        const [summary, entries, payments, org] = await Promise.all([
          tx.invoice.aggregate({ where, _sum: { total: true, paid: true }, _count: true }),
          tx.invoice.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            take: 100,
            select: { number: true, total: true, paid: true, createdAt: true, dueAt: true },
          }),
          tx.payment.aggregate({
            where: {
              AND: [financialWhere(req.auth), { customerId: id, currency, status: 'VERIFIED' }],
            },
            _sum: { amount: true },
          }),
          tx.organization.findUniqueOrThrow({ where: { id: req.auth.organizationId } }),
        ]);
        const business = jsonObject(jsonObject(org.settings).business),
          total = summary._sum.total ?? new Prisma.Decimal(0),
          paid = summary._sum.paid ?? new Prisma.Decimal(0);
        return {
          ...template('customer_statement', String(business.language ?? 'fr'), 'A4'),
          blank: false,
          number: `STATEMENT-${new Date().toISOString()}`,
          issuedAt: new Date().toISOString(),
          issuedDate: new Intl.DateTimeFormat('en-CA', { timeZone: org.timezone }).format(
            new Date(),
          ),
          brand: documentBrand(org),
          customer: { name: customer.name },
          currency,
          total: total.toFixed(),
          paid: paid.toFixed(),
          outstanding: total.sub(paid).toFixed(),
          collected: (payments._sum.amount ?? new Prisma.Decimal(0)).toFixed(),
          truncated: summary._count > 100,
          entries: entries.map((i) => ({
            number: i.number,
            date: i.createdAt.toISOString().slice(0, 10),
            total: i.total.toFixed(),
            paid: i.paid.toFixed(),
            outstanding: i.total.sub(i.paid).toFixed(),
          })),
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }
}
