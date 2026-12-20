import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { DocumentTemplate, Prisma } from '@operix/database';
import { isUUID } from 'class-validator';
import { DatabaseService } from '../platform/database.module';
import { assignedEntitlements } from '../platform/entitlements';
import { raiseSequence, RESERVED_PREFIXES, SCHEME_PREFIX, yearIn } from '../platform/numbering';
import { serializable } from '../platform/transaction';
import { jsonObject, requireOrganizationWide, validateBranch } from '../security/authorization';
import type { AuthContext } from '../security/request-context';
import { documentBrand } from '../workflows/document-templates';
import { STANDARD_TEMPLATES, type StandardTemplate } from './catalog';
import { studioDefaults, UNLIMITED_STUDIO, type StudioPolicy } from './policy';
import {
  advancedOptions,
  EMPTY_BRAND,
  parseBrand,
  parseLayout,
  type Brand,
  type Layout,
  type StudioKind,
} from './schema';

type Tx = Prisma.TransactionClient;
export type ResolvedTemplate = {
  key: string;
  kind: StudioKind;
  version: number;
  name: string;
  layout: Layout;
};
/** Branding fields printed by the existing screens, besides the logo. */
type LegacyBranding = Record<
  'address' | 'phone' | 'email' | 'nif' | 'rccm' | 'color' | 'terms' | 'paymentInstructions',
  string
>;

@Injectable()
export class StudioService {
  constructor(private readonly db: DatabaseService) {}

  audit(
    tx: Tx,
    ctx: AuthContext,
    action: string,
    resource: string,
    resourceId: string,
    metadata: Record<string, unknown> = {},
  ) {
    return tx.auditLog.create({
      data: {
        organizationId: ctx.organizationId,
        userId: ctx.userId,
        action,
        resource,
        resourceId,
        metadata: metadata as Prisma.InputJsonValue,
      },
    });
  }
  async names(ids: (string | null)[]) {
    const users = await this.db.user.findMany({
      where: { id: { in: [...new Set(ids.filter((id): id is string => !!id))] } },
      select: { id: true, firstName: true, lastName: true },
    });
    return new Map(users.map((u) => [u.id, `${u.firstName} ${u.lastName}`]));
  }

  // ------------------------------------------------------------ plan limits

  private subscription(tx: Tx, organizationId: string) {
    return tx.subscription.findFirst({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
      include: { plan: true },
    });
  }
  /** Read from the database on every command: the interface never decides entitlements. */
  async policy(tx: Tx, ctx: Pick<AuthContext, 'organizationId'>): Promise<StudioPolicy> {
    const subscription = await this.subscription(tx, ctx.organizationId);
    const terms = assignedEntitlements(subscription);
    // Same rule as the rest of the product: invitation-only pilots have no commercial limits.
    if (!terms || !subscription) return UNLIMITED_STUDIO;
    return terms.documentStudio ?? studioDefaults(subscription.plan.key);
  }
  async requireKind(tx: Tx, ctx: AuthContext, kind: StudioKind) {
    if (!(await this.policy(tx, ctx)).kinds.includes(kind))
      throw new ForbiddenException('This document type is not included in your plan');
  }
  private checkLayoutPlan(policy: StudioPolicy, layout: Layout) {
    const used = policy.advancedLayout ? [] : advancedOptions(layout);
    if (used.length) throw new ForbiddenException(`Not included in your plan: ${used.join(', ')}`);
  }

  // -------------------------------------------------------------- brand kit

  /** Until a brand kit is saved, the fields already entered in the settings are used. */
  async companyBrand(tx: Tx, organizationId: string): Promise<{ brand: Brand; version: number }> {
    const row = await tx.brandProfile.findFirst({ where: { organizationId, branchId: null } });
    if (row) return { brand: parseBrand(row.data), version: row.version };
    const org = await tx.organization.findUniqueOrThrow({ where: { id: organizationId } });
    const legacy = documentBrand(org);
    const language = jsonObject(jsonObject(org.settings).business).language;
    return {
      version: 0,
      brand: {
        ...EMPTY_BRAND,
        legalName: org.name.slice(0, 160),
        commercialName: org.name.slice(0, 160),
        address: legacy.address.slice(0, 300),
        phones: legacy.phone ? [legacy.phone.slice(0, 40)] : [],
        email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(legacy.email) ? legacy.email : '',
        nif: legacy.nif.slice(0, 60),
        rccm: legacy.rccm.slice(0, 80),
        mobileMoney: legacy.paymentInstructions.slice(0, 600),
        terms: legacy.terms.slice(0, 2000),
        primaryColor: legacy.color,
        language: language === 'en' ? 'en' : 'fr',
      },
    };
  }
  async effectiveBrand(tx: Tx, ctx: AuthContext, branchId: string | null) {
    if (branchId && (await this.policy(tx, ctx)).establishmentBranding) {
      const row = await tx.brandProfile.findFirst({
        where: { organizationId: ctx.organizationId, branchId },
      });
      if (row) return { brand: parseBrand(row.data), version: row.version, branchId };
    }
    return { ...(await this.companyBrand(tx, ctx.organizationId)), branchId: null };
  }
  async brands(ctx: AuthContext) {
    const company = await this.companyBrand(this.db, ctx.organizationId);
    const rows = await this.db.brandProfile.findMany({
      where: {
        organizationId: ctx.organizationId,
        branchId: ctx.branchIds.length ? { in: ctx.branchIds } : { not: null },
      },
    });
    return {
      company: { ...company, saved: company.version > 0 },
      establishments: rows.map((r) => ({
        branchId: r.branchId,
        version: r.version,
        brand: parseBrand(r.data),
      })),
    };
  }
  async saveBrand(
    ctx: AuthContext,
    input: { branchId?: string | null; version: number; data: unknown },
    legacyLogo = '',
  ) {
    requireOrganizationWide(ctx);
    const brand = parseBrand(input.data);
    if (!brand.commercialName.trim() && !brand.legalName.trim())
      throw new BadRequestException('The company name is required');
    const branchId = input.branchId ?? null;
    return serializable(this.db, async (tx) => {
      if (branchId) {
        await validateBranch(tx, ctx, branchId);
        if (!(await this.policy(tx, ctx)).establishmentBranding)
          throw new ForbiddenException('Establishment identities are not included in your plan');
      }
      if (new Set(brand.photoAssetIds).size !== brand.photoAssetIds.length)
        throw new BadRequestException('Each picture can only be used once');
      for (const [type, id] of [
        ['LOGO', brand.logoAssetId],
        ['LOGO', brand.secondaryLogoAssetId],
        ...brand.photoAssetIds.map((id) => ['PHOTO', id] as const),
      ] as const)
        if (
          id &&
          !(await tx.documentAsset.findFirst({
            where: {
              id,
              organizationId: ctx.organizationId,
              type,
              status: 'ACTIVE',
              currentVersion: { gt: 0 },
            },
          }))
        )
          throw new BadRequestException(
            type === 'LOGO' ? 'Select an uploaded logo' : 'Select an uploaded picture',
          );
      const current = await tx.brandProfile.findFirst({
        where: { organizationId: ctx.organizationId, branchId },
      });
      if ((current?.version ?? 0) !== input.version)
        throw new ConflictException('This identity was changed by someone else; reload it');
      const data = brand as unknown as Prisma.InputJsonValue;
      const row = current
        ? await tx.brandProfile.update({
            where: { id: current.id },
            data: { data, version: { increment: 1 }, updatedBy: ctx.userId },
          })
        : await tx.brandProfile.create({
            data: { organizationId: ctx.organizationId, branchId, data, updatedBy: ctx.userId },
          });
      if (!branchId) await this.syncLegacy(tx, ctx.organizationId, brand, legacyLogo);
      const before = current ? jsonObject(current.data) : {};
      await this.audit(tx, ctx, 'DOCUMENT_BRAND_UPDATED', 'brand-profile', row.id, {
        branchId,
        version: row.version,
        fields: Object.keys(brand).filter(
          (k) => JSON.stringify(before[k]) !== JSON.stringify(brand[k as keyof Brand]),
        ),
      });
      return { version: row.version, brand };
    });
  }
  /** Documents printed by the existing screens keep using one and the same identity. */
  private async syncLegacy(tx: Tx, organizationId: string, brand: Brand, logo: string) {
    const org = await tx.organization.findUniqueOrThrow({ where: { id: organizationId } });
    const settings = jsonObject(org.settings);
    const business = jsonObject(settings.business);
    const values: LegacyBranding = {
      address: brand.address,
      phone: brand.phones.join(' / ').slice(0, 100),
      email: brand.email,
      nif: brand.nif,
      rccm: brand.rccm,
      color: brand.primaryColor,
      terms: brand.terms,
      paymentInstructions: [brand.bank, brand.mobileMoney].filter(Boolean).join('\n'),
    };
    await tx.organization.update({
      where: { id: organizationId },
      data: {
        settings: {
          ...settings,
          business: {
            industry: 'general',
            language: 'fr',
            format: 'A4',
            ...business,
            branding: { ...values, logo },
          },
        } as Prisma.InputJsonValue,
      },
    });
  }
  async removeEstablishmentBrand(ctx: AuthContext, branchId: string) {
    requireOrganizationWide(ctx);
    return serializable(this.db, async (tx) => {
      const { count } = await tx.brandProfile.deleteMany({
        where: { organizationId: ctx.organizationId, branchId },
      });
      if (!count) throw new NotFoundException('Establishment identity not found');
      await this.audit(tx, ctx, 'DOCUMENT_BRAND_REMOVED', 'brand-profile', branchId);
      return { removed: true };
    });
  }

  // --------------------------------------------------------------- templates

  /** Standard and global templates this company may use, under the GHT policy. */
  private async library(tx: Tx, organizationId: string) {
    const [policies, globals, subscription] = await Promise.all([
      tx.documentTemplatePolicy.findMany(),
      tx.documentTemplate.findMany({
        where: { organizationId: null, status: 'PUBLISHED' },
        include: { versions: { orderBy: { version: 'desc' }, take: 1 } },
        orderBy: { createdAt: 'asc' },
      }),
      this.subscription(tx, organizationId),
    ]);
    const byKey = new Map(policies.map((p) => [p.templateKey, p]));
    const planKey = subscription?.plan.key;
    const allowed = (key: string) => {
      const rule = byKey.get(key);
      if (!rule) return true;
      if (!rule.active) return false;
      if (!rule.planKeys.length && !rule.organizationIds.length) return true;
      return (
        rule.organizationIds.includes(organizationId) ||
        (!!planKey && rule.planKeys.includes(planKey))
      );
    };
    const all: StandardTemplate[] = [
      ...STANDARD_TEMPLATES,
      ...globals.map((g) => ({
        key: g.id,
        kind: g.kind as StudioKind,
        version: g.versions[0].version,
        name: { fr: g.name, en: g.name },
        industries: g.industries as StandardTemplate['industries'],
        layout: parseLayout(g.kind as StudioKind, g.versions[0].layout),
      })),
    ];
    return all.filter((t) => allowed(t.key));
  }
  private companyTemplates(tx: Tx, organizationId: string) {
    return tx.documentTemplate.findMany({
      where: { organizationId, status: { not: 'ARCHIVED' } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  }
  async templates(ctx: AuthContext) {
    const [policy, library, own, defaults] = await Promise.all([
      this.policy(this.db, ctx),
      this.library(this.db, ctx.organizationId),
      this.companyTemplates(this.db, ctx.organizationId),
      this.db.documentTemplateDefault.findMany({ where: { organizationId: ctx.organizationId } }),
    ]);
    return {
      standard: library
        .filter((t) => policy.kinds.includes(t.kind))
        .map((t) => ({
          ...t,
          locked: !policy.advancedLayout && advancedOptions(t.layout).length > 0,
        })),
      company: own.map((t, i) => ({
        id: t.id,
        kind: t.kind,
        name: t.name,
        status: t.status,
        revision: t.revision,
        currentVersion: t.currentVersion,
        updatedAt: t.updatedAt,
        draft: t.draft,
        // Nothing is deleted on a downgrade: the oldest templates stay usable.
        withinPlan: policy.maxTemplates === null || i < policy.maxTemplates,
      })),
      defaults: Object.fromEntries(defaults.map((d) => [d.kind, d.templateKey])),
    };
  }
  /** Template used for issuing: published, entitled and of the right type. */
  async resolveTemplate(
    tx: Tx,
    ctx: AuthContext,
    kind: StudioKind,
    key?: string | null,
  ): Promise<ResolvedTemplate> {
    const policy = await this.policy(tx, ctx);
    const library = await this.library(tx, ctx.organizationId);
    const find = async (wanted: string): Promise<ResolvedTemplate> => {
      const standard = library.find((t) => t.key === wanted && t.kind === kind);
      if (standard) {
        this.checkLayoutPlan(policy, standard.layout);
        return { ...standard, name: standard.name.fr };
      }
      const own = await this.companyTemplates(tx, ctx.organizationId);
      const index = own.findIndex((t) => t.id === wanted && t.kind === kind);
      const row = own[index];
      if (!row || row.status !== 'PUBLISHED')
        throw new NotFoundException('Published template not found for this document type');
      if (policy.maxTemplates !== null && index >= policy.maxTemplates)
        throw new ForbiddenException('This template is beyond the limit of your plan');
      const version = await tx.documentTemplateVersion.findUniqueOrThrow({
        where: { templateId_version: { templateId: row.id, version: row.currentVersion } },
      });
      const layout = parseLayout(kind, version.layout);
      this.checkLayoutPlan(policy, layout);
      return { key: row.id, kind, version: version.version, name: row.name, layout };
    };
    if (key) return find(key);
    const preferred = await tx.documentTemplateDefault.findUnique({
      where: { organizationId_kind: { organizationId: ctx.organizationId, kind } },
    });
    if (preferred)
      try {
        return await find(preferred.templateKey);
      } catch {
        // The default was archived or is no longer in the plan: use a standard template.
      }
    const fallback = library.find(
      (t) => t.kind === kind && (policy.advancedLayout || !advancedOptions(t.layout).length),
    );
    if (!fallback) throw new NotFoundException('No template is available for this document type');
    return { ...fallback, name: fallback.name.fr };
  }
  private async own(tx: Tx, ctx: AuthContext, id: string): Promise<DocumentTemplate> {
    const row = isUUID(id)
      ? await tx.documentTemplate.findFirst({
          where: { id, organizationId: ctx.organizationId, status: { not: 'ARCHIVED' } },
        })
      : null;
    if (!row) throw new NotFoundException('Template not found');
    return row;
  }
  /** Copies a standard, global or own template into a new company draft. */
  async duplicate(ctx: AuthContext, sourceKey: string, name: string) {
    return serializable(this.db, async (tx) => {
      const policy = await this.policy(tx, ctx);
      const existing = await this.companyTemplates(tx, ctx.organizationId);
      if (policy.maxTemplates !== null && existing.length >= policy.maxTemplates)
        throw new ForbiddenException(`Your plan includes ${policy.maxTemplates} custom templates`);
      const standard = (await this.library(tx, ctx.organizationId)).find(
        (t) => t.key === sourceKey,
      );
      const source = standard
        ? { kind: standard.kind, layout: standard.layout, baseKey: standard.key }
        : await this.own(tx, ctx, sourceKey).then((t) => ({
            kind: t.kind as StudioKind,
            layout: parseLayout(t.kind as StudioKind, t.draft),
            baseKey: t.baseKey,
          }));
      await this.requireKind(tx, ctx, source.kind);
      this.checkLayoutPlan(policy, source.layout);
      const row = await tx.documentTemplate.create({
        data: {
          organizationId: ctx.organizationId,
          kind: source.kind,
          name: name.trim(),
          baseKey: source.baseKey,
          draft: source.layout as unknown as Prisma.InputJsonValue,
          createdBy: ctx.userId,
          updatedBy: ctx.userId,
        },
      });
      await this.audit(tx, ctx, 'DOCUMENT_TEMPLATE_CREATED', 'document-template', row.id, {
        from: sourceKey,
      });
      return row;
    });
  }
  async saveTemplate(
    ctx: AuthContext,
    id: string,
    input: { name: string; revision: number; layout: unknown },
  ) {
    return serializable(this.db, async (tx) => {
      const row = await this.own(tx, ctx, id);
      const layout = parseLayout(row.kind as StudioKind, input.layout);
      this.checkLayoutPlan(await this.policy(tx, ctx), layout);
      if (row.revision !== input.revision)
        throw new ConflictException('This template was changed by someone else; reload it');
      const saved = await tx.documentTemplate.update({
        where: { id },
        data: {
          name: input.name.trim(),
          draft: layout as unknown as Prisma.InputJsonValue,
          revision: { increment: 1 },
          updatedBy: ctx.userId,
        },
      });
      await this.audit(tx, ctx, 'DOCUMENT_TEMPLATE_SAVED', 'document-template', id, {
        revision: saved.revision,
      });
      return saved;
    });
  }
  async publishTemplate(ctx: AuthContext, id: string) {
    return serializable(this.db, async (tx) => {
      const row = await this.own(tx, ctx, id);
      const policy = await this.policy(tx, ctx);
      const layout = parseLayout(row.kind as StudioKind, row.draft);
      this.checkLayoutPlan(policy, layout);
      const position = (await this.companyTemplates(tx, ctx.organizationId)).findIndex(
        (t) => t.id === id,
      );
      if (policy.maxTemplates !== null && position >= policy.maxTemplates)
        throw new ForbiddenException('This template is beyond the limit of your plan');
      return this.publish(tx, ctx, row, layout);
    });
  }
  private async publish(tx: Tx, ctx: AuthContext, row: DocumentTemplate, layout: Layout) {
    const version = row.currentVersion + 1;
    await tx.documentTemplateVersion.create({
      data: {
        templateId: row.id,
        version,
        layout: layout as unknown as Prisma.InputJsonValue,
        createdBy: ctx.userId,
      },
    });
    const saved = await tx.documentTemplate.update({
      where: { id: row.id },
      data: { status: 'PUBLISHED', currentVersion: version, updatedBy: ctx.userId },
    });
    await this.audit(tx, ctx, 'DOCUMENT_TEMPLATE_PUBLISHED', 'document-template', row.id, {
      version,
    });
    return saved;
  }
  /** Draft back to a published version, or to the template it was created from. */
  async restoreTemplate(ctx: AuthContext, id: string, version?: number) {
    return serializable(this.db, async (tx) => {
      const row = await this.own(tx, ctx, id);
      let layout: unknown;
      if (version) {
        const found = await tx.documentTemplateVersion.findUnique({
          where: { templateId_version: { templateId: id, version } },
        });
        if (!found) throw new NotFoundException('Template version not found');
        layout = found.layout;
      } else {
        const base = (await this.library(tx, ctx.organizationId)).find(
          (t) => t.key === row.baseKey,
        );
        if (!base) throw new NotFoundException('The original template is no longer available');
        layout = base.layout;
      }
      const saved = await tx.documentTemplate.update({
        where: { id },
        data: {
          draft: parseLayout(row.kind as StudioKind, layout) as unknown as Prisma.InputJsonValue,
          revision: { increment: 1 },
          updatedBy: ctx.userId,
        },
      });
      await this.audit(tx, ctx, 'DOCUMENT_TEMPLATE_RESTORED', 'document-template', id, {
        version: version ?? null,
      });
      return saved;
    });
  }
  async templateVersions(ctx: AuthContext, id: string) {
    await this.own(this.db, ctx, id);
    const rows = await this.db.documentTemplateVersion.findMany({
      where: { templateId: id },
      orderBy: { version: 'desc' },
      take: 50,
    });
    const names = await this.names(rows.map((r) => r.createdBy));
    return rows.map((r) => ({
      version: r.version,
      createdAt: r.createdAt,
      createdBy: names.get(r.createdBy) ?? '',
    }));
  }
  async archiveTemplate(ctx: AuthContext, id: string) {
    return serializable(this.db, async (tx) => {
      await this.own(tx, ctx, id);
      await tx.documentTemplate.update({
        where: { id },
        data: { status: 'ARCHIVED', updatedBy: ctx.userId },
      });
      await tx.documentTemplateDefault.deleteMany({
        where: { organizationId: ctx.organizationId, templateKey: id },
      });
      await this.audit(tx, ctx, 'DOCUMENT_TEMPLATE_ARCHIVED', 'document-template', id);
      return { archived: true };
    });
  }
  async setDefault(ctx: AuthContext, kind: StudioKind, templateKey: string) {
    return serializable(this.db, async (tx) => {
      const template = await this.resolveTemplate(tx, ctx, kind, templateKey);
      const id = { organizationId: ctx.organizationId, kind };
      await tx.documentTemplateDefault.upsert({
        where: { organizationId_kind: id },
        create: { ...id, templateKey: template.key },
        update: { templateKey: template.key },
      });
      await this.audit(tx, ctx, 'DOCUMENT_TEMPLATE_DEFAULT', 'document-template', template.key, {
        kind,
      });
      return { kind, templateKey: template.key };
    });
  }

  // --------------------------------------------------------------- numbering

  async numbering(ctx: AuthContext) {
    const org = await this.db.organization.findUniqueOrThrow({
      where: { id: ctx.organizationId },
    });
    const year = yearIn(org.timezone);
    const [schemes, sequences] = await Promise.all([
      this.db.documentNumberScheme.findMany({
        where: { organizationId: org.id },
        orderBy: { createdAt: 'asc' },
      }),
      this.db.numberSequence.findMany({
        where: { organizationId: org.id, key: { endsWith: `-${year}` } },
      }),
    ]);
    const used = new Map(sequences.map((s) => [s.key, s.value]));
    return {
      year,
      schemes: schemes.map((s) => {
        const last = used.get(`${s.prefix}-${year}`) ?? 0;
        return { ...s, last, next: `${s.prefix}-${year}-${String(last + 1).padStart(6, '0')}` };
      }),
    };
  }
  async saveNumbering(
    ctx: AuthContext,
    input: { kind: StudioKind; branchId?: string | null; prefix: string; startAt?: number },
  ) {
    requireOrganizationWide(ctx);
    const prefix = input.prefix.trim().toUpperCase();
    if (!SCHEME_PREFIX.test(prefix))
      throw new BadRequestException('Use up to 8 letters or digits, with one optional suffix');
    if (RESERVED_PREFIXES.has(prefix))
      throw new BadRequestException('This prefix is reserved by Operix');
    const branchId = input.branchId ?? null;
    return serializable(this.db, async (tx) => {
      if (branchId) await validateBranch(tx, ctx, branchId);
      const org = await tx.organization.findUniqueOrThrow({ where: { id: ctx.organizationId } });
      const clash = await tx.documentNumberScheme.findFirst({
        where: {
          organizationId: org.id,
          prefix,
          NOT: { kind: input.kind, branchId },
        },
      });
      if (clash)
        throw new ConflictException('This prefix is already used by another document type');
      const current = await tx.documentNumberScheme.findFirst({
        where: { organizationId: org.id, kind: input.kind, branchId },
      });
      const row = current
        ? await tx.documentNumberScheme.update({
            where: { id: current.id },
            data: { prefix, updatedBy: ctx.userId },
          })
        : await tx.documentNumberScheme.create({
            data: {
              organizationId: org.id,
              branchId,
              kind: input.kind,
              prefix,
              updatedBy: ctx.userId,
            },
          });
      const key = `${prefix}-${yearIn(org.timezone)}`;
      if (input.startAt !== undefined && !(await raiseSequence(tx, org.id, key, input.startAt - 1)))
        throw new ConflictException('Numbers already issued cannot be allocated again');
      await this.audit(tx, ctx, 'DOCUMENT_NUMBERING_UPDATED', 'document-numbering', row.id, {
        kind: input.kind,
        branchId,
        previous: current?.prefix ?? null,
        prefix,
        startAt: input.startAt ?? null,
      });
      return row;
    });
  }

  // ------------------------------------------------------ GHT administration

  async globalCatalog() {
    const [policies, globals, plans] = await Promise.all([
      this.db.documentTemplatePolicy.findMany(),
      this.db.documentTemplate.findMany({
        where: { organizationId: null, status: { not: 'ARCHIVED' } },
        orderBy: { createdAt: 'asc' },
      }),
      this.db.subscriptionPlan.findMany({ select: { key: true, name: true } }),
    ]);
    const rule = (key: string) => {
      const found = policies.find((p) => p.templateKey === key);
      return {
        active: found?.active ?? true,
        planKeys: found?.planKeys ?? [],
        organizationIds: found?.organizationIds ?? [],
      };
    };
    return {
      plans,
      standard: STANDARD_TEMPLATES.map((t) => ({ ...t, ...rule(t.key) })),
      global: globals.map((t) => ({ ...t, ...rule(t.id) })),
    };
  }
  private async global(tx: Tx, id: string) {
    const row = await tx.documentTemplate.findFirst({
      where: { id, organizationId: null, status: { not: 'ARCHIVED' } },
    });
    if (!row) throw new NotFoundException('Global template not found');
    return row;
  }
  createGlobal(ctx: AuthContext, baseKey: string, name: string, industries: string[]) {
    const base = STANDARD_TEMPLATES.find((t) => t.key === baseKey);
    if (!base) throw new NotFoundException('Standard template not found');
    return serializable(this.db, async (tx) => {
      const row = await tx.documentTemplate.create({
        data: {
          organizationId: null,
          kind: base.kind,
          name: name.trim(),
          baseKey,
          industries,
          draft: base.layout as unknown as Prisma.InputJsonValue,
          createdBy: ctx.userId,
          updatedBy: ctx.userId,
        },
      });
      await this.audit(tx, ctx, 'GLOBAL_TEMPLATE_CREATED', 'document-template', row.id);
      return row;
    });
  }
  saveGlobal(
    ctx: AuthContext,
    id: string,
    input: { name: string; revision: number; industries: string[]; layout: unknown },
  ) {
    return serializable(this.db, async (tx) => {
      const row = await this.global(tx, id);
      if (row.revision !== input.revision)
        throw new ConflictException('This template was changed by someone else; reload it');
      const saved = await tx.documentTemplate.update({
        where: { id },
        data: {
          name: input.name.trim(),
          industries: input.industries,
          draft: parseLayout(
            row.kind as StudioKind,
            input.layout,
          ) as unknown as Prisma.InputJsonValue,
          revision: { increment: 1 },
          updatedBy: ctx.userId,
        },
      });
      await this.audit(tx, ctx, 'GLOBAL_TEMPLATE_SAVED', 'document-template', id);
      return saved;
    });
  }
  publishGlobal(ctx: AuthContext, id: string) {
    return serializable(this.db, async (tx) => {
      const row = await this.global(tx, id);
      return this.publish(tx, ctx, row, parseLayout(row.kind as StudioKind, row.draft));
    });
  }
  setAvailability(
    ctx: AuthContext,
    templateKey: string,
    input: { active: boolean; planKeys: string[]; organizationIds: string[] },
  ) {
    return serializable(this.db, async (tx) => {
      if (!STANDARD_TEMPLATES.some((t) => t.key === templateKey)) {
        if (!isUUID(templateKey)) throw new NotFoundException('Template not found');
        await this.global(tx, templateKey);
      }
      const plans = await tx.subscriptionPlan.count({ where: { key: { in: input.planKeys } } });
      const companies = await tx.organization.count({
        where: { id: { in: input.organizationIds } },
      });
      if (
        plans !== new Set(input.planKeys).size ||
        companies !== new Set(input.organizationIds).size
      )
        throw new BadRequestException('Unknown plan or company');
      const data = { ...input, updatedBy: ctx.userId };
      const row = await tx.documentTemplatePolicy.upsert({
        where: { templateKey },
        create: { templateKey, ...data },
        update: data,
      });
      await this.audit(tx, ctx, 'GLOBAL_TEMPLATE_AVAILABILITY', 'document-template', templateKey, {
        ...input,
      });
      return row;
    });
  }
}
