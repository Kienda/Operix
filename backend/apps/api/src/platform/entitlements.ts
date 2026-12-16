import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { Prisma } from '@operix/database';
import { moduleOfPermission } from '@operix/permissions';
import { parseStudioPolicy, type StudioPolicy } from '../documents/policy';

export const BUSINESS_FEATURES = [
  'documents',
  'sales',
  'cash',
  'inventory',
  'projects',
  'hr',
  'reporting',
  'logistics',
  'real_estate',
  'education',
  'production',
] as const;
export const AI_FEATURES = [
  'ai_assistant',
  'ai_agent',
  'ai_document_recognition',
  'ai_voice_assistant',
  'ai_business_analysis',
  'ai_automation',
] as const;
export const FEATURES = [...BUSINESS_FEATURES, ...AI_FEATURES] as const;
export type Feature = (typeof FEATURES)[number];
export type Entitlements = {
  features: Feature[];
  maxUsers: number | null;
  maxBranches: number | null;
  /** Optional Document Studio limits; plans without them use the defaults of their tier. */
  documentStudio?: StudioPolicy;
};
/** Suggested feature bundles; administrators configure pricing separately. */
export const PLAN_PRESETS: Record<string, Entitlements> = {
  essential: { features: ['documents', 'sales'], maxUsers: 2, maxBranches: 1 },
  starter: { features: ['documents', 'sales'], maxUsers: 2, maxBranches: 1 },
  professional: {
    features: ['documents', 'sales', 'inventory', 'reporting'],
    maxUsers: 5,
    maxBranches: 1,
  },
  commerce: {
    features: ['documents', 'sales', 'cash', 'inventory', 'reporting'],
    maxUsers: 10,
    maxBranches: 2,
  },
  business: {
    features: [
      'documents',
      'sales',
      'cash',
      'inventory',
      'projects',
      'hr',
      'reporting',
      'production',
    ],
    maxUsers: 15,
    maxBranches: 3,
  },
  enterprise: { features: [...BUSINESS_FEATURES], maxUsers: null, maxBranches: null },
};

/** No AI implementation is released. A database override cannot change this ceiling. */
export const FEATURE_READINESS = Object.fromEntries(
  FEATURES.map((key) => [
    key,
    {
      implemented: ['documents', 'sales', 'inventory', 'projects', 'reporting'].includes(key),
      tested: ['documents', 'sales', 'inventory', 'projects', 'reporting'].includes(key),
      defaultEnabled: ['documents', 'sales', 'inventory', 'projects', 'reporting'].includes(key),
    },
  ]),
) as Record<Feature, { implemented: boolean; tested: boolean; defaultEnabled: boolean }>;

export async function effectiveEntitlements(
  tx: Prisma.TransactionClient,
  organizationId: string,
  base: Entitlements | null,
  now = new Date(),
) {
  const [overrides, releases] = await Promise.all([
    tx.companyFeatureOverride.findMany({
      where: { organizationId, startsAt: { lte: now }, expiresAt: { gt: now }, revokedAt: null },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    }),
    tx.platformFeatureRelease.findMany(),
  ]);
  const policy: Entitlements = base
    ? { ...base, features: [...base.features] }
    : { features: [...BUSINESS_FEATURES], maxUsers: null, maxBranches: null };
  const features = new Set<Feature>(policy.features);
  for (const row of overrides) {
    if (row.enabled) features.add(row.feature as Feature);
    else features.delete(row.feature as Feature);
  }
  policy.features = [...features].filter((key) => {
    const ready = FEATURE_READINESS[key];
    return (
      ready?.implemented &&
      ready.tested &&
      (releases.find((r) => r.key === key)?.enabled ?? ready.defaultEnabled)
    );
  });
  // Preserve the invitation-only pilot's null policy until commercial configuration is used.
  return !base && !overrides.length && !releases.length ? null : policy;
}
export function parseEntitlements(raw: unknown): Entitlements | null {
  // Null preserves existing pilot plans; no new plan can silently inherit it.
  if (raw == null) return null;
  const p = raw as Entitlements;
  if (
    !p ||
    typeof p !== 'object' ||
    !Array.isArray(p.features) ||
    p.features.some((f) => !FEATURES.includes(f)) ||
    new Set(p.features).size !== p.features.length ||
    ![p.maxUsers, p.maxBranches].every((n) => n === null || (Number.isSafeInteger(n) && n! > 0))
  )
    throw new BadRequestException('Invalid subscription entitlements');
  return {
    features: [...p.features],
    maxUsers: p.maxUsers,
    maxBranches: p.maxBranches,
    ...(p.documentStudio == null ? {} : { documentStudio: parseStudioPolicy(p.documentStudio) }),
  };
}
/** Assigned terms remain stable when a default plan is edited. */
export function assignedEntitlements(
  subscription: { agreement?: unknown; plan: { entitlements: unknown } } | null,
) {
  const agreement = subscription?.agreement as { entitlements?: unknown } | null;
  return parseEntitlements(
    agreement && Object.hasOwn(agreement, 'entitlements')
      ? agreement.entitlements
      : subscription?.plan.entitlements,
  );
}
const PREFIX_FEATURE: Record<string, Feature> = {
  customers: 'sales',
  leads: 'sales',
  services: 'sales',
  quotations: 'sales',
  contracts: 'sales',
  invoices: 'sales',
  payments: 'sales',
  receipts: 'documents',
  documents: 'documents',
  expenses: 'cash',
  balances: 'sales',
  inventory: 'inventory',
  suppliers: 'inventory',
  purchase_orders: 'inventory',
  procurement: 'inventory',
  projects: 'projects',
  tasks: 'projects',
  milestones: 'projects',
  employees: 'hr',
  attendance: 'hr',
  payroll: 'hr',
  leave: 'hr',
  reports: 'reporting',
  production: 'production',
  work_orders: 'production',
  credit_notes: 'sales',
  rolls: 'inventory',
  sheets: 'inventory',
  waste: 'inventory',
  purchase_requests: 'inventory',
  supplier_invoices: 'inventory',
  assets: 'production',
  machines: 'production',
  employee_documents: 'hr',
  leave_requests: 'hr',
};
export function entitledPermissions(permissions: string[], policy: Entitlements | null) {
  if (!policy) return permissions;
  const moduleFeatures: Record<string, Feature> = {
    crm: 'sales',
    sales: 'sales',
    contracts: 'sales',
    finance: 'sales',
    inventory: 'inventory',
    procurement: 'inventory',
    projects: 'projects',
    work_orders: 'production',
    production: 'production',
    assets: 'production',
    hr: 'hr',
    payroll: 'hr',
    attendance: 'hr',
    security: 'projects',
    documents: 'documents',
    reports: 'reporting',
    portal: 'sales',
  };
  return permissions.filter((p) => {
    const module = moduleOfPermission(p);
    if (!module) return false;
    if (['core', 'platform', 'notifications'].includes(module)) return true;
    if (
      [
        'customers.view',
        'invoices.view',
        'payments.view',
        'receipts.view',
        'documents.view',
        'documents.download',
      ].includes(p)
    )
      return true;
    const feature = PREFIX_FEATURE[p.split('.')[0]] ?? moduleFeatures[module];
    return !!feature && policy.features.includes(feature);
  });
}
export function subscriptionReadOnly(
  subscription: { status: string; endsAt: Date | null; graceEndsAt?: Date | null } | null,
  now = new Date(),
) {
  if (!subscription) return false; // existing invitation-only pilot policy
  if (!['TRIAL', 'ACTIVE', 'EXPIRING_SOON'].includes(subscription.status)) return true;
  const deadline = subscription.graceEndsAt ?? subscription.endsAt;
  return !!deadline && deadline <= now;
}

/** Must run in the caller's serializable transaction to protect concurrent quotas. */
export async function assertCapacity(
  tx: Prisma.TransactionClient,
  organizationId: string,
  resource: 'users' | 'branches',
  invitingEmail?: string,
  billingOnboarding = false,
) {
  const subscription = await tx.subscription.findFirst({
    where: { organizationId },
    orderBy: { createdAt: 'desc' },
    include: { plan: true },
  });
  if (subscriptionReadOnly(subscription) && !billingOnboarding)
    throw new ForbiddenException('Subscription is read-only');
  const policy = assignedEntitlements(subscription);
  const limit = resource === 'users' ? policy?.maxUsers : policy?.maxBranches;
  if (limit == null) return;
  let count =
    resource === 'users'
      ? await tx.organizationUser.count({ where: { organizationId, status: 'ACTIVE' } })
      : await tx.branch.count({ where: { organizationId, isActive: true } });
  if (invitingEmail)
    count += await tx.invitation.count({
      where: {
        organizationId,
        acceptedAt: null,
        revokedAt: null,
        expiresAt: { gt: new Date() },
        email: { not: invitingEmail },
      },
    });
  if (count >= limit) throw new ForbiddenException(`Subscription ${resource} limit reached`);
}
