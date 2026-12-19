import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { DocumentAsset, Prisma } from '@operix/database';
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from 'node:crypto';
import { DatabaseService } from '../platform/database.module';
import { serializable } from '../platform/transaction';
import { branchWhere, can, requirePermissions, validateBranch } from '../security/authorization';
import type { AuthContext } from '../security/request-context';
import { normalizeImage, type NormalizedImage } from './images';
import { toPdf } from './pdf';
import { STUDIO_KINDS, type StudioKind } from './schema';
import { StudioService } from './studio.service';

export type AssetType = 'LOGO' | 'PHOTO' | 'STAMP' | 'SIGNATURE';
/** Part of the company identity: printed on every document, without rights or approval. */
const IDENTITY = ['LOGO', 'PHOTO'];
const isIdentity = (type: string) => IDENTITY.includes(type);
export type AssetInput = {
  type?: AssetType;
  name: string;
  branchId?: string | null;
  holderUserId?: string | null;
  holderName?: string;
  holderTitle?: string;
  kinds?: string[];
  requiresApproval?: boolean;
};
const APPLY: Record<'STAMP' | 'SIGNATURE', string> = {
  STAMP: 'documents.stamps.apply',
  SIGNATURE: 'documents.signatures.apply',
};

@Injectable()
export class AssetsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly studio: StudioService,
  ) {}

  /** Derived from the encryption key already deployed for payment evidence; never reused as is. */
  private key() {
    const master = Buffer.from(process.env.OPERIX_PAYMENT_EVIDENCE_KEY ?? '', 'base64');
    if (master.length !== 32)
      throw new ServiceUnavailableException('Secure image storage is not configured');
    return Buffer.from(hkdfSync('sha256', master, '', 'operix/document-assets/v1', 32));
  }
  private aad(row: { organizationId: string; assetId: string; version: number; mimeType: string }) {
    return Buffer.from(`${row.organizationId}:${row.assetId}:${row.version}:${row.mimeType}`);
  }

  async bytes(tx: Prisma.TransactionClient, organizationId: string, versionId: string) {
    const row = await tx.documentAssetVersion.findFirst({
      where: { id: versionId, organizationId },
    });
    if (!row) throw new NotFoundException('Image not found');
    const decipher = createDecipheriv('aes-256-gcm', this.key(), Buffer.from(row.iv));
    decipher.setAuthTag(Buffer.from(row.tag));
    decipher.setAAD(this.aad(row));
    try {
      const bytes = Buffer.concat([decipher.update(Buffer.from(row.ciphertext)), decipher.final()]);
      if (createHash('sha256').update(bytes).digest('hex') !== row.sha256) throw new Error();
      return { bytes, mimeType: row.mimeType, width: row.width, height: row.height };
    } catch {
      throw new ServiceUnavailableException('Image integrity check failed');
    }
  }
  currentVersion(tx: Prisma.TransactionClient, asset: DocumentAsset) {
    return tx.documentAssetVersion.findUnique({
      where: { assetId_version: { assetId: asset.id, version: asset.currentVersion } },
    });
  }

  /**
   * Managers see every asset. Everyone else sees logos plus the stamps and signatures
   * personally assigned to them; the image itself is only ever returned to managers.
   */
  async list(ctx: AuthContext) {
    const manager = can(ctx, 'documents.assets.manage');
    const rows = await this.db.documentAsset.findMany({
      where: {
        organizationId: ctx.organizationId,
        ...this.branchFilter(ctx),
        ...(manager
          ? {}
          : {
              status: 'ACTIVE',
              OR: [{ type: { in: IDENTITY } }, { grants: { some: { userId: ctx.userId } } }],
            }),
      },
      orderBy: [{ type: 'asc' }, { createdAt: 'asc' }],
      include: { grants: { select: { userId: true } } },
    });
    const usable = await this.usableIds(this.db, ctx.organizationId, ctx);
    return rows.map(({ grants, ...row }) => ({
      ...row,
      withinPlan: isIdentity(row.type) || usable.has(row.id),
      ...(manager ? { userIds: grants.map((g) => g.userId) } : {}),
    }));
  }
  private branchFilter(ctx: AuthContext): Prisma.DocumentAssetWhereInput {
    const branch = branchWhere(ctx).branchId;
    return branch ? { AND: [{ OR: [{ branchId: null }, { branchId: branch }] }] } : {};
  }
  /** After a downgrade the oldest assets stay usable; the others are kept, not deleted. */
  private async usableIds(tx: Prisma.TransactionClient, organizationId: string, ctx: AuthContext) {
    const policy = await this.studio.policy(tx, ctx);
    const rows = await tx.documentAsset.findMany({
      where: { organizationId, type: { in: ['STAMP', 'SIGNATURE'] }, status: 'ACTIVE' },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true, type: true },
    });
    const take = (type: string, max: number | null) =>
      rows.filter((r) => r.type === type).slice(0, max ?? undefined);
    return new Set(
      [...take('STAMP', policy.maxStamps), ...take('SIGNATURE', policy.maxSignatures)].map(
        (r) => r.id,
      ),
    );
  }

  /** Logos and pictures belong to the brand kit; stamps and signatures to their own administrators. */
  private authorize(ctx: AuthContext, type: string) {
    requirePermissions(
      ctx,
      isIdentity(type) ? 'documents.brand.manage' : 'documents.assets.manage',
    );
  }
  private async find(tx: Prisma.TransactionClient, ctx: AuthContext, id: string) {
    const asset = await tx.documentAsset.findFirst({
      where: { id, organizationId: ctx.organizationId, ...this.branchFilter(ctx) },
    });
    if (!asset) throw new NotFoundException('Stamp, signature or logo not found');
    return asset;
  }
  private async validate(tx: Prisma.TransactionClient, ctx: AuthContext, input: AssetInput) {
    if (input.kinds?.some((k) => !STUDIO_KINDS.includes(k as StudioKind)))
      throw new BadRequestException('Unknown document type');
    if (input.branchId) await validateBranch(tx, ctx, input.branchId);
    else if (branchWhere(ctx).branchId)
      throw new ForbiddenException('Select one of your establishments');
    if (input.requiresApproval && !(await this.studio.policy(tx, ctx)).approvals)
      throw new ForbiddenException('Approvals are not included in your plan');
    if (
      input.holderUserId &&
      !(await tx.organizationUser.findFirst({
        where: { organizationId: ctx.organizationId, userId: input.holderUserId, status: 'ACTIVE' },
      }))
    )
      throw new BadRequestException('The signatory must be an active member of the company');
  }

  async create(ctx: AuthContext, input: AssetInput & { type: AssetType }) {
    this.authorize(ctx, input.type);
    return serializable(this.db, async (tx) => {
      await this.validate(tx, ctx, input);
      if (!isIdentity(input.type)) {
        const policy = await this.studio.policy(tx, ctx);
        const max = input.type === 'STAMP' ? policy.maxStamps : policy.maxSignatures;
        const count = await tx.documentAsset.count({
          where: {
            organizationId: ctx.organizationId,
            type: input.type,
            status: { not: 'REVOKED' },
          },
        });
        if (max !== null && count >= max)
          throw new ForbiddenException(
            `Your plan includes ${max} ${input.type === 'STAMP' ? 'stamp(s)' : 'signature(s)'}`,
          );
      }
      const asset = await tx.documentAsset.create({
        data: {
          organizationId: ctx.organizationId,
          type: input.type,
          name: input.name.trim(),
          branchId: input.branchId ?? null,
          holderUserId: input.type === 'SIGNATURE' ? (input.holderUserId ?? null) : null,
          holderName: input.holderName?.trim() ?? '',
          holderTitle: input.holderTitle?.trim() ?? '',
          kinds: input.kinds ?? [],
          requiresApproval: !isIdentity(input.type) && (input.requiresApproval ?? false),
          createdBy: ctx.userId,
        },
      });
      await this.studio.audit(tx, ctx, 'DOCUMENT_ASSET_CREATED', 'document-asset', asset.id, {
        type: input.type,
        name: asset.name,
      });
      return asset;
    });
  }

  async update(ctx: AuthContext, id: string, input: AssetInput) {
    return serializable(this.db, async (tx) => {
      const asset = await this.find(tx, ctx, id);
      this.authorize(ctx, asset.type);
      if (asset.status === 'REVOKED') throw new ConflictException('This item has been revoked');
      await this.validate(tx, ctx, input);
      const data = {
        name: input.name.trim(),
        branchId: input.branchId ?? null,
        holderUserId: asset.type === 'SIGNATURE' ? (input.holderUserId ?? null) : null,
        holderName: input.holderName?.trim() ?? '',
        holderTitle: input.holderTitle?.trim() ?? '',
        kinds: input.kinds ?? [],
        requiresApproval: !isIdentity(asset.type) && (input.requiresApproval ?? false),
      };
      const updated = await tx.documentAsset.update({ where: { id }, data });
      await this.studio.audit(tx, ctx, 'DOCUMENT_ASSET_UPDATED', 'document-asset', id, data);
      return updated;
    });
  }

  /** A replacement is a new version; documents already issued keep the old one. */
  async upload(ctx: AuthContext, id: string, body: unknown, mimeType: string) {
    const image: NormalizedImage = normalizeImage(body, mimeType);
    // Final check with the very library that will print it.
    try {
      await toPdf(
        [{ w: 100, h: 100, ops: [{ k: 'image', x: 0, y: 0, w: 50, h: 50, src: 'logo' }] }],
        { logo: image.bytes },
        { title: '', author: '', date: '2026-01-01', language: 'fr' },
      );
    } catch {
      throw new BadRequestException('This image cannot be printed; export it again as PNG');
    }
    const key = this.key();
    return serializable(this.db, async (tx) => {
      const asset = await this.find(tx, ctx, id);
      this.authorize(ctx, asset.type);
      if (asset.status === 'REVOKED') throw new ConflictException('This item has been revoked');
      const version = asset.currentVersion + 1;
      const meta = {
        organizationId: ctx.organizationId,
        assetId: id,
        version,
        mimeType: image.mimeType,
      };
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', key, iv);
      cipher.setAAD(this.aad(meta));
      const ciphertext = Buffer.concat([cipher.update(image.bytes), cipher.final()]);
      const sha256 = createHash('sha256').update(image.bytes).digest('hex');
      await tx.documentAssetVersion.create({
        data: {
          ...meta,
          width: image.width,
          height: image.height,
          sha256,
          ciphertext,
          iv,
          tag: cipher.getAuthTag(),
          createdBy: ctx.userId,
        },
      });
      // An approval was given for the previous image, not for this one.
      await tx.documentAssetUse.updateMany({
        where: { assetId: id, status: { in: ['PENDING', 'APPROVED'] } },
        data: { status: 'PENDING', decidedBy: null, decidedAt: null },
      });
      const updated = await tx.documentAsset.update({
        where: { id },
        data: { currentVersion: version },
      });
      await this.studio.audit(tx, ctx, 'DOCUMENT_ASSET_VERSION', 'document-asset', id, {
        version,
        sha256,
      });
      return updated;
    });
  }

  async setStatus(ctx: AuthContext, id: string, status: 'ACTIVE' | 'INACTIVE' | 'REVOKED') {
    return serializable(this.db, async (tx) => {
      const asset = await this.find(tx, ctx, id);
      this.authorize(ctx, asset.type);
      if (asset.status === status) return asset;
      if (asset.status === 'REVOKED')
        throw new ConflictException('A revoked stamp or signature cannot be reactivated');
      if (status === 'REVOKED') {
        await tx.documentAssetGrant.deleteMany({ where: { assetId: id } });
        const open = await tx.documentAssetUse.findMany({
          where: { assetId: id, status: { in: ['PENDING', 'APPROVED'] } },
        });
        for (const use of open)
          if (use.requestedBy !== ctx.userId)
            await tx.documentAssetUse.update({
              where: { id: use.id },
              data: {
                status: 'REJECTED',
                decidedBy: ctx.userId,
                decidedAt: new Date(),
                reason: 'Revoked',
              },
            });
      }
      const updated = await tx.documentAsset.update({ where: { id }, data: { status } });
      await this.studio.audit(tx, ctx, `DOCUMENT_ASSET_${status}`, 'document-asset', id);
      return updated;
    });
  }

  async setGrants(ctx: AuthContext, id: string, userIds: string[]) {
    requirePermissions(ctx, 'documents.assets.manage');
    return serializable(this.db, async (tx) => {
      const asset = await this.find(tx, ctx, id);
      if (isIdentity(asset.type) || asset.status === 'REVOKED')
        throw new BadRequestException('Only active stamps and signatures are assigned to people');
      const unique = [...new Set(userIds)];
      const members = await tx.organizationUser.count({
        where: { organizationId: ctx.organizationId, userId: { in: unique }, status: 'ACTIVE' },
      });
      if (members !== unique.length)
        throw new BadRequestException('Select active members of the company');
      await tx.documentAssetGrant.deleteMany({
        where: { assetId: id, userId: { notIn: unique } },
      });
      await tx.documentAssetGrant.createMany({
        data: unique.map((userId) => ({
          organizationId: ctx.organizationId,
          assetId: id,
          userId,
          createdBy: ctx.userId,
        })),
        skipDuplicates: true,
      });
      await this.studio.audit(tx, ctx, 'DOCUMENT_ASSET_ASSIGNED', 'document-asset', id, {
        userIds: unique,
      });
      return { id, userIds: unique };
    });
  }

  async image(ctx: AuthContext, id: string) {
    const asset = await this.find(this.db, ctx, id);
    if (!isIdentity(asset.type)) this.authorize(ctx, asset.type);
    const version = await this.currentVersion(this.db, asset);
    if (!version) throw new NotFoundException('No image uploaded yet');
    return this.bytes(this.db, ctx.organizationId, version.id);
  }

  /**
   * Every condition for using a stamp or signature. Being allowed to create the document
   * is deliberately not one of them.
   */
  async authorizeUse(
    tx: Prisma.TransactionClient,
    ctx: AuthContext,
    type: 'STAMP' | 'SIGNATURE',
    id: string,
    target: { kind: StudioKind; sourceId: string; branchId: string | null },
  ) {
    requirePermissions(ctx, APPLY[type]);
    const asset = await tx.documentAsset.findFirst({
      where: {
        id,
        type,
        organizationId: ctx.organizationId,
        status: 'ACTIVE',
        grants: { some: { userId: ctx.userId } },
      },
    });
    if (!asset) throw new ForbiddenException('This stamp or signature is not assigned to you');
    const version = await this.currentVersion(tx, asset);
    if (!version) throw new BadRequestException('This stamp or signature has no image');
    if (asset.kinds.length && !asset.kinds.includes(target.kind))
      throw new ForbiddenException('This stamp or signature is not allowed on this document type');
    if (asset.branchId && asset.branchId !== target.branchId)
      throw new ForbiddenException('This stamp or signature belongs to another establishment');
    if (!(await this.usableIds(tx, ctx.organizationId, ctx)).has(asset.id))
      throw new ForbiddenException('This stamp or signature is beyond the limit of your plan');
    const approval = await tx.documentAssetUse.findFirst({
      where: {
        assetId: id,
        kind: target.kind,
        sourceId: target.sourceId,
        requestedBy: ctx.userId,
        status: 'APPROVED',
      },
    });
    if (asset.requiresApproval && !approval)
      throw new ConflictException({
        message: 'An approval is required before using this stamp or signature',
        code: 'ASSET_APPROVAL_REQUIRED',
      });
    return { asset, version, approval };
  }
  async recordUse(
    tx: Prisma.TransactionClient,
    ctx: AuthContext,
    use: Awaited<ReturnType<AssetsService['authorizeUse']>>,
    document: { id: string; kind: string; sourceId: string },
  ) {
    const data = {
      status: 'USED',
      documentId: document.id,
      assetVersion: use.version.version,
      usedAt: new Date(),
    };
    if (use.approval) await tx.documentAssetUse.update({ where: { id: use.approval.id }, data });
    else
      await tx.documentAssetUse.create({
        data: {
          ...data,
          organizationId: ctx.organizationId,
          assetId: use.asset.id,
          kind: document.kind,
          sourceId: document.sourceId,
          requestedBy: ctx.userId,
        },
      });
  }

  async uses(ctx: AuthContext, status?: string) {
    const manager = can(ctx, 'documents.assets.manage');
    const rows = await this.db.documentAssetUse.findMany({
      where: {
        organizationId: ctx.organizationId,
        ...(status ? { status } : {}),
        asset: this.branchFilter(ctx),
        ...(manager
          ? {}
          : { OR: [{ requestedBy: ctx.userId }, { asset: { holderUserId: ctx.userId } }] }),
      },
      orderBy: { requestedAt: 'desc' },
      take: 100,
      include: {
        asset: { select: { name: true, type: true, holderUserId: true } },
        document: { select: { number: true } },
      },
    });
    const users = await this.studio.names(rows.flatMap((r) => [r.requestedBy, r.decidedBy]));
    return rows.map((r) => ({
      ...r,
      requestedByName: users.get(r.requestedBy) ?? '',
      decidedByName: r.decidedBy ? (users.get(r.decidedBy) ?? '') : '',
      canDecide:
        r.status === 'PENDING' &&
        r.requestedBy !== ctx.userId &&
        (manager || r.asset.holderUserId === ctx.userId),
    }));
  }
  async decide(ctx: AuthContext, id: string, approve: boolean, reason?: string) {
    return serializable(this.db, async (tx) => {
      const use = await tx.documentAssetUse.findFirst({
        where: {
          id,
          organizationId: ctx.organizationId,
          status: 'PENDING',
          asset: { ...this.branchFilter(ctx), status: 'ACTIVE' },
        },
        include: { asset: true },
      });
      if (!use) throw new NotFoundException('Approval request not found');
      if (use.asset.holderUserId !== ctx.userId) requirePermissions(ctx, 'documents.assets.manage');
      if (use.requestedBy === ctx.userId)
        throw new ForbiddenException('Another authorized person must approve this request');
      const updated = await tx.documentAssetUse.update({
        where: { id },
        data: {
          status: approve ? 'APPROVED' : 'REJECTED',
          decidedBy: ctx.userId,
          decidedAt: new Date(),
          reason: reason?.trim() || null,
        },
      });
      await this.studio.audit(
        tx,
        ctx,
        approve ? 'DOCUMENT_ASSET_USE_APPROVED' : 'DOCUMENT_ASSET_USE_REJECTED',
        'document-asset',
        use.assetId,
        { kind: use.kind, sourceId: use.sourceId },
      );
      return updated;
    });
  }
}
