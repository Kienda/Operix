import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type IssuedDocument } from '@operix/database';
import { createHash } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import { DatabaseService } from '../platform/database.module';
import { documentNumber, nextNumber } from '../platform/numbering';
import { serializable } from '../platform/transaction';
import {
  can,
  financialWhere,
  jsonObject,
  recordWhere,
  requirePermissions,
} from '../security/authorization';
import type { AuthContext } from '../security/request-context';
import { AssetsService } from './assets.service';
import { SAMPLE_BRAND, sampleData } from './catalog';
import { documentTitle } from './labels';
import {
  PHOTO_KEYS,
  render,
  RENDERER_VERSION,
  withVoidMark,
  type DocumentData,
  type DocumentLine,
  type DocumentModel,
  type ImageInfo,
  type Page,
} from './layout';
import { drawingHash, toPdf, type ImageBytes } from './pdf';
import {
  parseBrand,
  parseLayout,
  type Brand,
  type DocumentLanguage,
  type StudioKind,
  parseFieldValues,
} from './schema';
import { StudioService } from './studio.service';

type Tx = Prisma.TransactionClient;
type ImageKey = keyof ImageBytes;
type ImageRef = ImageInfo & { versionId: string; sha256: string };
export type IssueInput = {
  requestId: string;
  kind: StudioKind;
  sourceId: string;
  templateKey?: string | null;
  language?: DocumentLanguage;
  stampId?: string | null;
  signatureId?: string | null;
  fields?: unknown[];
};
type Source = {
  branchId: string | null;
  customerId: string;
  number: string | null;
  data: Omit<DocumentData, 'number' | 'issuedDate'>;
};
const VIEW: Record<StudioKind, string> = {
  quotation: 'quotations.view',
  proforma: 'quotations.view',
  invoice: 'invoices.view',
  payment_receipt: 'receipts.view',
};
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const today = (timezone: string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(new Date());

@Injectable()
export class IssueService {
  constructor(
    private readonly db: DatabaseService,
    private readonly studio: StudioService,
    private readonly assets: AssetsService,
  ) {}

  // --------------------------------------------------- authoritative sources

  /**
   * Reads the values from the record owned by the existing sales and finance services.
   * Nothing is recalculated and nothing is written: the client only names the record.
   */
  private async source(tx: Tx, ctx: AuthContext, kind: StudioKind, id: string): Promise<Source> {
    requirePermissions(ctx, VIEW[kind]);
    const contact = async (customerId: string, name?: string) => {
      const row = await tx.businessRecord.findFirst({
        where: { id: customerId, organizationId: ctx.organizationId, module: 'customers' },
      });
      const data = jsonObject(row?.data);
      return {
        name: name || row?.name || '',
        address: str(data.address).slice(0, 300),
        phone: str(data.phone).slice(0, 60),
        email: str(data.email).slice(0, 254),
      };
    };
    if (kind === 'quotation' || kind === 'proforma') {
      const row = await tx.businessRecord.findFirst({
        where: {
          AND: [recordWhere(ctx, 'quotations'), { id, status: { in: ['PENDING', 'APPROVED'] } }],
        },
      });
      if (!row) throw new NotFoundException('Send the quotation first: drafts cannot be issued');
      const d = jsonObject(row.data);
      if (!Array.isArray(d.items) || !d.items.length || !str(d.customerId) || !str(d.total))
        throw new BadRequestException('This quotation has no itemized pricing');
      return {
        branchId: row.branchId,
        customerId: str(d.customerId),
        number: kind === 'quotation' ? row.number : null,
        data: {
          validUntil: str(d.validUntil) || null,
          subject: row.name,
          currency: str(d.currency),
          customer: await contact(str(d.customerId)),
          items: lines(d.items),
          subtotal: str(d.subtotal),
          tax: str(d.tax),
          taxRate: str(d.taxRate),
          total: str(d.total),
        },
      };
    }
    if (kind === 'invoice') {
      const row = await tx.invoice.findFirst({
        where: {
          AND: [financialWhere(ctx), { id, status: { in: ['ISSUED', 'PARTIAL', 'PAID'] } }],
        },
      });
      const d = jsonObject(jsonObject(row?.data).document);
      if (!row || !Array.isArray(d.items)) throw new NotFoundException('Issued invoice not found');
      const billed = jsonObject(d.customer);
      return {
        branchId: row.branchId,
        customerId: row.customerId,
        number: row.number,
        data: {
          dueAt: str(d.dueAt) || null,
          currency: row.currency,
          customer: {
            name: str(billed.name),
            address: str(billed.address),
            phone: str(billed.phone),
            email: str(billed.email),
          },
          items: lines(d.items),
          subtotal: row.subtotal.toFixed(),
          tax: row.tax.toFixed(),
          taxRate: str(d.taxRate),
          total: row.total.toFixed(),
          paid: row.paid.toFixed(),
          outstanding: row.total.sub(row.paid).toFixed(),
        },
      };
    }
    const row = await tx.payment.findFirst({
      where: { AND: [financialWhere(ctx), { id, status: 'VERIFIED' }] },
    });
    const d = jsonObject(jsonObject(row?.data).receipt);
    if (!row || !str(d.number))
      throw new NotFoundException('A receipt exists only once the payment is verified');
    // Balances as recorded when this payment was verified; later payments never change them.
    const balances = (Array.isArray(d.invoiceBalances) ? d.invoiceBalances : []).map(jsonObject);
    const sum = (key: string) =>
      balances.reduce((total, b) => total.add(str(b[key]) || '0'), new Prisma.Decimal(0));
    const allocated = (Array.isArray(d.allocations) ? d.allocations : [])
      .map(jsonObject)
      .reduce((total, a) => total.add(str(a.amount) || '0'), new Prisma.Decimal(0));
    return {
      branchId: row.branchId,
      customerId: row.customerId,
      number: str(d.number),
      data: {
        currency: row.currency,
        customer: await contact(row.customerId, str(jsonObject(d.customer).name)),
        total: row.amount.toFixed(),
        method: row.method,
        reference: row.reference,
        unallocated: row.amount.sub(allocated).toFixed(),
        ...(balances.length
          ? {
              invoices: balances.map((b) => str(b.number)),
              invoiceTotal: sum('paid').add(sum('outstanding')).toFixed(),
              paid: sum('paid').toFixed(),
              outstanding: sum('outstanding').toFixed(),
            }
          : {}),
      },
    };
  }

  /** Records that can be turned into an official document, with their current document. */
  async sources(ctx: AuthContext, kind: StudioKind, search: string) {
    requirePermissions(ctx, VIEW[kind]);
    await this.studio.requireKind(this.db, ctx, kind);
    type Row = {
      id: string;
      number: string;
      customer: string;
      total: string;
      currency: string;
      date: Date;
    };
    const q = search.trim().slice(0, 100);
    const contains = { contains: q, mode: 'insensitive' as const };
    let rows: Row[];
    if (kind === 'quotation' || kind === 'proforma') {
      const found = await this.db.businessRecord.findMany({
        where: {
          AND: [
            recordWhere(ctx, 'quotations'),
            { status: { in: ['PENDING', 'APPROVED'] } },
            q ? { OR: [{ number: contains }, { name: contains }] } : {},
          ],
        },
        orderBy: { createdAt: 'desc' },
        take: 50,
      });
      const customers = await this.db.businessRecord.findMany({
        where: {
          organizationId: ctx.organizationId,
          module: 'customers',
          id: { in: found.map((r) => str(jsonObject(r.data).customerId)).filter(Boolean) },
        },
        select: { id: true, name: true },
      });
      rows = found.map((r) => {
        const d = jsonObject(r.data);
        return {
          id: r.id,
          number: r.number ?? '',
          customer: customers.find((c) => c.id === d.customerId)?.name ?? '',
          total: str(d.total),
          currency: str(d.currency),
          date: r.createdAt,
        };
      });
    } else if (kind === 'invoice') {
      const found = await this.db.invoice.findMany({
        where: {
          AND: [
            financialWhere(ctx),
            { status: { in: ['ISSUED', 'PARTIAL', 'PAID'] } },
            q ? { OR: [{ number: contains }, { customer: { name: contains } }] } : {},
          ],
        },
        include: { customer: { select: { name: true } } },
        orderBy: { createdAt: 'desc' },
        take: 50,
      });
      rows = found
        .filter((r) => jsonObject(r.data).document)
        .map((r) => ({
          id: r.id,
          number: r.number,
          customer: r.customer.name,
          total: r.total.toFixed(),
          currency: r.currency,
          date: r.createdAt,
        }));
    } else {
      const found = await this.db.payment.findMany({
        where: {
          AND: [
            financialWhere(ctx),
            { status: 'VERIFIED' },
            q ? { OR: [{ number: contains }, { customer: { name: contains } }] } : {},
          ],
        },
        include: { customer: { select: { name: true } } },
        orderBy: { createdAt: 'desc' },
        take: 50,
      });
      rows = found.flatMap((r) => {
        const receipt = jsonObject(jsonObject(r.data).receipt);
        return str(receipt.number)
          ? [
              {
                id: r.id,
                number: str(receipt.number),
                customer: r.customer.name,
                total: r.amount.toFixed(),
                currency: r.currency,
                date: r.createdAt,
              },
            ]
          : [];
      });
    }
    const issued = await this.db.issuedDocument.findMany({
      where: {
        organizationId: ctx.organizationId,
        kind,
        status: 'ISSUED',
        sourceId: { in: rows.map((r) => r.id) },
      },
      select: { id: true, sourceId: true, number: true },
    });
    return rows.map((r) => ({
      ...r,
      document: issued.find((d) => d.sourceId === r.id) ?? null,
    }));
  }

  // -------------------------------------------------------------- rendering

  private async logos(tx: Tx, ctx: AuthContext, brand: Brand) {
    const refs: Partial<Record<ImageKey, ImageRef>> = {};
    for (const [key, id, type] of [
      ['logo', brand.logoAssetId, 'LOGO'],
      ['logo2', brand.secondaryLogoAssetId, 'LOGO'],
      ...PHOTO_KEYS.map((key, i) => [key, brand.photoAssetIds[i] ?? null, 'PHOTO'] as const),
    ] as const) {
      if (!id) continue;
      const asset = await tx.documentAsset.findFirst({
        where: { id, organizationId: ctx.organizationId, type, status: 'ACTIVE' },
      });
      const version = asset && (await this.assets.currentVersion(tx, asset));
      if (version) refs[key] = reference(version);
    }
    return refs;
  }
  private async load(tx: Tx, organizationId: string, refs: Partial<Record<ImageKey, ImageRef>>) {
    const bytes: ImageBytes = {};
    const urls: Partial<Record<ImageKey, string>> = {};
    for (const [key, ref] of Object.entries(refs) as [ImageKey, ImageRef][]) {
      const image = await this.assets.bytes(tx, organizationId, ref.versionId);
      bytes[key] = image.bytes;
      urls[key] = `data:${image.mimeType};base64,${image.bytes.toString('base64')}`;
    }
    return { bytes, urls };
  }

  /** Template preview: invented values only, and never a real stamp or signature. */
  async previewTemplate(
    ctx: AuthContext,
    input: {
      kind: StudioKind;
      layout: unknown;
      language?: DocumentLanguage;
      blank?: boolean;
      brand?: unknown;
    },
  ) {
    const layout = parseLayout(input.kind, input.layout);
    const brand = input.brand
      ? parseBrand(input.brand)
      : (await this.studio.companyBrand(this.db, ctx.organizationId)).brand;
    const refs = await this.logos(this.db, ctx, brand);
    // Empty identity fields show an example so that the result can be judged at once.
    const shown = input.blank ? brand : withExamples(brand);
    const pages = render({
      kind: input.kind,
      language: input.language ?? brand.language,
      layout,
      brand: shown,
      images: refs,
      mode: input.blank ? 'blank' : 'sample',
      data: sampleData(input.kind),
    });
    return { pages, images: (await this.load(this.db, ctx.organizationId, refs)).urls };
  }
  /** GHT preview: no company identity is involved. */
  previewGlobal(kind: StudioKind, raw: unknown, language: DocumentLanguage) {
    const pages = render({
      kind,
      language,
      layout: parseLayout(kind, raw),
      brand: SAMPLE_BRAND,
      images: {},
      mode: 'sample',
      data: sampleData(kind),
    });
    return { pages, images: {} };
  }
  /** Blank stationery: printed identity and empty lines. Creates no record and no number. */
  async stationery(
    ctx: AuthContext,
    kind: StudioKind,
    templateKey: string | undefined,
    language: DocumentLanguage | undefined,
  ) {
    await this.studio.requireKind(this.db, ctx, kind);
    const template = await this.studio.resolveTemplate(this.db, ctx, kind, templateKey);
    const { brand } = await this.studio.companyBrand(this.db, ctx.organizationId);
    const refs = await this.logos(this.db, ctx, brand);
    const lang = language ?? brand.language;
    const org = await this.db.organization.findUniqueOrThrow({
      where: { id: ctx.organizationId },
    });
    const pages = render({
      kind,
      language: lang,
      layout: template.layout,
      brand,
      images: refs,
      mode: 'blank',
      data: sampleData(kind),
    });
    const title = documentTitle(kind, lang);
    const pdf = await toPdf(pages, (await this.load(this.db, ctx.organizationId, refs)).bytes, {
      title,
      author: brand.commercialName || brand.legalName,
      date: today(org.timezone),
      language: lang,
    });
    return { pdf, filename: `${kind}-vierge.pdf` };
  }

  private async model(tx: Tx, ctx: AuthContext, input: Omit<IssueInput, 'requestId'>) {
    await this.studio.requireKind(tx, ctx, input.kind);
    const source = await this.source(tx, ctx, input.kind, input.sourceId);
    const template = await this.studio.resolveTemplate(tx, ctx, input.kind, input.templateKey);
    const { brand, version: brandVersion } = await this.studio.effectiveBrand(
      tx,
      ctx,
      source.branchId,
    );
    return {
      source,
      template,
      fields: parseFieldValues(template.layout, input.fields),
      brand,
      brandVersion,
      language: input.language ?? brand.language,
      refs: await this.logos(tx, ctx, brand),
    };
  }
  /** What the document will look like, before it exists. Marked as a specimen. */
  async previewDocument(ctx: AuthContext, input: Omit<IssueInput, 'requestId'>) {
    const m = await this.model(this.db, ctx, input);
    const org = await this.db.organization.findUniqueOrThrow({
      where: { id: ctx.organizationId },
    });
    const pages = render({
      kind: input.kind,
      language: m.language,
      layout: m.template.layout,
      brand: m.brand,
      images: m.refs,
      mode: 'sample',
      data: {
        ...m.source.data,
        number: m.source.number ?? '……',
        issuedDate: today(org.timezone),
        ...(m.fields.length ? { fields: m.fields } : {}),
      },
    });
    return {
      pages,
      images: (await this.load(this.db, ctx.organizationId, m.refs)).urls,
      templateKey: m.template.key,
      language: m.language,
      // The lines this template asks to fill in.
      fieldLabels: m.fields.map((f) => f.label),
    };
  }

  // ---------------------------------------------------------------- issuing

  /**
   * Creates the official document in one serializable transaction: idempotent per request,
   * one valid document per record, number allocated atomically, content frozen. It writes
   * no invoice, payment, balance or stock movement.
   */
  async issue(ctx: AuthContext, input: IssueInput) {
    const requestHash = createHash('sha256')
      .update(
        JSON.stringify([
          input.kind,
          input.sourceId,
          input.templateKey ?? null,
          input.language ?? null,
          input.stampId ?? null,
          input.signatureId ?? null,
          input.fields ?? [],
        ]),
      )
      .digest('hex');
    const execute = () =>
      serializable(this.db, async (tx) => {
        const replay = await tx.issuedDocument.findFirst({
          where: { organizationId: ctx.organizationId, requestId: input.requestId },
        });
        if (replay) {
          if (replay.requestHash !== requestHash || replay.createdBy !== ctx.userId)
            throw new ConflictException('Request ID already used');
          return this.summary(replay);
        }
        const m = await this.model(tx, ctx, input);
        const previous = await tx.issuedDocument.findFirst({
          where: {
            organizationId: ctx.organizationId,
            kind: input.kind,
            sourceId: input.sourceId,
          },
          orderBy: { revision: 'desc' },
        });
        if (previous?.status === 'ISSUED')
          throw new ConflictException({
            message: 'An official document already exists for this record; reprint it or void it',
            code: 'DOCUMENT_ALREADY_ISSUED',
          });
        const target = {
          kind: input.kind,
          sourceId: input.sourceId,
          branchId: m.source.branchId,
        };
        const uses = {
          stamp: input.stampId
            ? await this.assets.authorizeUse(tx, ctx, 'STAMP', input.stampId, target)
            : null,
          signature: input.signatureId
            ? await this.assets.authorizeUse(tx, ctx, 'SIGNATURE', input.signatureId, target)
            : null,
        };
        const org = await tx.organization.findUniqueOrThrow({ where: { id: ctx.organizationId } });
        const revision = (previous?.revision ?? 0) + 1;
        // Only a pro forma needs its own number; every other record already has one.
        const number =
          m.source.number ??
          previous?.number ??
          (await documentNumber(tx, org, 'proforma', m.source.branchId, () =>
            nextNumber(tx, org.id, 'proformas'),
          ));
        const refs: Partial<Record<ImageKey, ImageRef>> = {
          ...m.refs,
          ...(uses.stamp ? { stamp: reference(uses.stamp.version) } : {}),
          ...(uses.signature ? { signature: reference(uses.signature.version) } : {}),
        };
        const model: DocumentModel = {
          kind: input.kind,
          language: m.language,
          layout: m.template.layout,
          brand: m.brand,
          images: refs,
          ...(uses.signature
            ? {
                signatory: {
                  name: uses.signature.asset.holderName,
                  title: uses.signature.asset.holderTitle,
                },
              }
            : {}),
          mode: 'issued',
          data: {
            ...m.source.data,
            number: revision > 1 ? `${number} (R${revision})` : number,
            issuedDate: today(org.timezone),
            ...(m.fields.length ? { fields: m.fields } : {}),
          },
        };
        const pages = render(model);
        const snapshot = {
          ...model,
          templateName: m.template.name,
          brandVersion: m.brandVersion,
          assets: {
            stamp: uses.stamp && assetSnapshot(uses.stamp),
            signature: uses.signature && assetSnapshot(uses.signature),
          },
        };
        const document = await tx.issuedDocument.create({
          data: {
            organizationId: org.id,
            branchId: m.source.branchId,
            customerId: m.source.customerId,
            kind: input.kind,
            sourceId: input.sourceId,
            number,
            revision,
            requestId: input.requestId,
            requestHash,
            templateKey: m.template.key,
            templateVersion: m.template.version,
            language: m.language,
            customerName: m.source.data.customer.name,
            currency: m.source.data.currency,
            total: m.source.data.total,
            snapshot: snapshot as unknown as Prisma.InputJsonValue,
            drawing: gzipSync(JSON.stringify(pages)),
            drawingHash: drawingHash(pages),
            rendererVersion: RENDERER_VERSION,
            createdBy: ctx.userId,
          },
        });
        for (const use of [uses.stamp, uses.signature])
          if (use) await this.assets.recordUse(tx, ctx, use, document);
        await this.studio.audit(tx, ctx, 'DOCUMENT_ISSUED', 'issued-document', document.id, {
          kind: input.kind,
          number,
          revision,
          templateKey: m.template.key,
          templateVersion: m.template.version,
          stampId: input.stampId ?? null,
          signatureId: input.signatureId ?? null,
        });
        return this.summary(document);
      });
    try {
      return await execute();
    } catch (e) {
      // A concurrent identical request won the race: read its result.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') return execute();
      throw e;
    }
  }
  private summary(row: IssuedDocument) {
    const { snapshot: _snapshot, drawing: _drawing, requestHash: _hash, ...rest } = row;
    return { ...rest, total: row.total.toFixed() };
  }

  async requestApproval(
    ctx: AuthContext,
    input: { assetId: string; kind: StudioKind; sourceId: string },
  ) {
    requirePermissions(ctx, 'documents.issue');
    return serializable(this.db, async (tx) => {
      await this.source(tx, ctx, input.kind, input.sourceId);
      const asset = await tx.documentAsset.findFirst({
        where: {
          id: input.assetId,
          organizationId: ctx.organizationId,
          status: 'ACTIVE',
          requiresApproval: true,
          grants: { some: { userId: ctx.userId } },
        },
      });
      if (!asset) throw new ForbiddenException('This stamp or signature is not assigned to you');
      const open = { ...input, requestedBy: ctx.userId, status: { in: ['PENDING', 'APPROVED'] } };
      const existing = await tx.documentAssetUse.findFirst({ where: open });
      if (existing) return existing;
      const row = await tx.documentAssetUse.create({
        data: { ...input, organizationId: ctx.organizationId, requestedBy: ctx.userId },
      });
      await this.studio.audit(
        tx,
        ctx,
        'DOCUMENT_ASSET_USE_REQUESTED',
        'document-asset',
        input.assetId,
        { kind: input.kind, sourceId: input.sourceId },
      );
      return row;
    });
  }

  // ------------------------------------------------------- issued documents

  /** Reading never depends on the plan: issued documents survive a downgrade. */
  private visible(ctx: AuthContext): Prisma.IssuedDocumentWhereInput {
    const kinds = (Object.keys(VIEW) as StudioKind[]).filter((k) => can(ctx, VIEW[k]));
    // Same tenant, branch, customer and ownership rules as invoices and payments.
    const scope = financialWhere(ctx) as unknown as Prisma.IssuedDocumentWhereInput;
    return { AND: [scope, { kind: { in: kinds } }] };
  }
  async list(
    ctx: AuthContext,
    filter: {
      kind?: string;
      status?: string;
      search?: string;
      from?: string;
      to?: string;
      page: number;
    },
  ) {
    const contains = {
      contains: filter.search?.trim().slice(0, 100),
      mode: 'insensitive' as const,
    };
    const where: Prisma.IssuedDocumentWhereInput = {
      AND: [
        this.visible(ctx),
        filter.kind ? { kind: filter.kind } : {},
        filter.status ? { status: filter.status } : {},
        contains.contains ? { OR: [{ number: contains }, { customerName: contains }] } : {},
        filter.from ? { createdAt: { gte: new Date(`${filter.from}T00:00:00Z`) } } : {},
        filter.to ? { createdAt: { lte: new Date(`${filter.to}T23:59:59.999Z`) } } : {},
      ],
    };
    const take = 25;
    const [total, rows] = await Promise.all([
      this.db.issuedDocument.count({ where }),
      this.db.issuedDocument.findMany({
        where,
        omit: { snapshot: true, drawing: true, requestHash: true },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (filter.page - 1) * take,
        take,
      }),
    ]);
    const names = await this.studio.names(rows.map((r) => r.createdBy));
    return {
      total,
      pages: Math.max(1, Math.ceil(total / take)),
      rows: rows.map((r) => ({
        ...r,
        total: r.total.toFixed(),
        createdByName: names.get(r.createdBy) ?? '',
      })),
    };
  }
  async find(tx: Tx, ctx: AuthContext, id: string) {
    const row = await tx.issuedDocument.findFirst({
      where: { AND: [this.visible(ctx), { id }] },
    });
    if (!row) throw new NotFoundException('Issued document not found');
    return row;
  }
  private drawing(row: IssuedDocument): Page[] {
    const pages = JSON.parse(gunzipSync(Buffer.from(row.drawing)).toString('utf8')) as Page[];
    if (drawingHash(pages) !== row.drawingHash)
      throw new InternalServerErrorException('Issued document integrity check failed');
    return row.status === 'VOID' ? withVoidMark(pages, row.language as DocumentLanguage) : pages;
  }
  private refs(row: IssuedDocument) {
    return jsonObject(jsonObject(row.snapshot).images) as Partial<Record<ImageKey, ImageRef>>;
  }
  async open(row: IssuedDocument) {
    const { urls } = await this.load(this.db, row.organizationId, this.refs(row));
    return { pages: this.drawing(row), images: urls };
  }
  async get(ctx: AuthContext, id: string) {
    const row = await this.find(this.db, ctx, id);
    const names = await this.studio.names([row.createdBy, row.voidedBy]);
    const snapshot = jsonObject(row.snapshot);
    return {
      ...this.summary(row),
      templateName: str(snapshot.templateName),
      assets: jsonObject(snapshot.assets),
      customerPhone: str(jsonObject(jsonObject(snapshot.data).customer).phone),
      customerEmail: str(jsonObject(jsonObject(snapshot.data).customer).email),
      createdByName: names.get(row.createdBy) ?? '',
      voidedByName: row.voidedBy ? (names.get(row.voidedBy) ?? '') : '',
      ...(await this.open(row)),
    };
  }
  async pdf(row: IssuedDocument) {
    const snapshot = jsonObject(row.snapshot) as unknown as DocumentModel;
    const { bytes } = await this.load(this.db, row.organizationId, this.refs(row));
    const pdf = await toPdf(this.drawing(row), bytes, {
      title: `${documentTitle(row.kind as StudioKind, row.language as DocumentLanguage)} ${snapshot.data.number}`,
      author: snapshot.brand.commercialName || snapshot.brand.legalName,
      date: snapshot.data.issuedDate,
      language: row.language,
    });
    const suffix = row.revision > 1 ? `-R${row.revision}` : '';
    return { pdf, filename: `${row.number}${suffix}.pdf`.replace(/[^A-Za-z0-9._-]/g, '_') };
  }
  async download(ctx: AuthContext, id: string) {
    const row = await this.find(this.db, ctx, id);
    const file = await this.pdf(row);
    await this.studio.audit(this.db, ctx, 'DOCUMENT_DOWNLOADED', 'issued-document', id, {
      number: row.number,
      revision: row.revision,
    });
    return file;
  }
  /** Withdraws the printed document. The invoice, payment or quotation itself is untouched. */
  async void(ctx: AuthContext, id: string, reason: string) {
    return serializable(this.db, async (tx) => {
      const row = await this.find(tx, ctx, id);
      if (row.status === 'VOID') return this.summary(row);
      const updated = await tx.issuedDocument.update({
        where: { id },
        data: {
          status: 'VOID',
          voidedBy: ctx.userId,
          voidedAt: new Date(),
          voidReason: reason.trim(),
        },
      });
      await this.studio.audit(tx, ctx, 'DOCUMENT_VOIDED', 'issued-document', id, {
        number: row.number,
        revision: row.revision,
        reason: reason.trim(),
      });
      return this.summary(updated);
    });
  }
}

function lines(items: unknown[]): DocumentLine[] {
  return items.map((raw) => {
    const row = jsonObject(raw);
    if (!['description', 'quantity', 'unitPrice', 'lineTotal'].every((k) => str(row[k])))
      throw new BadRequestException('Invalid document lines');
    return {
      description: str(row.description),
      unit: str(row.unit),
      quantity: str(row.quantity),
      unitPrice: str(row.unitPrice),
      discount: str(row.discount) || '0',
      lineTotal: str(row.lineTotal),
    };
  });
}
const reference = (v: { id: string; sha256: string; width: number; height: number }): ImageRef => ({
  versionId: v.id,
  sha256: v.sha256,
  width: v.width,
  height: v.height,
});
const assetSnapshot = (use: Awaited<ReturnType<AssetsService['authorizeUse']>>) => ({
  id: use.asset.id,
  name: use.asset.name,
  version: use.version.version,
  approvedBy: use.approval?.decidedBy ?? null,
});
function withExamples(brand: Brand): Brand {
  const result = { ...brand };
  for (const key of ['nameAr', 'address', 'nif', 'rccm'] as const)
    if (!result[key]) result[key] = SAMPLE_BRAND[key];
  if (!result.phones.length) result.phones = SAMPLE_BRAND.phones;
  return result;
}
