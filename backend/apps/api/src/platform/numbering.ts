import { Prisma } from '@operix/database';

/** Server-assigned document numbers. The client never chooses them for these modules. */
export const NUMBER_FORMATS: Record<string, { prefix: string; yearly: boolean; width: number }> = {
  'subscription-invoices': { prefix: 'GHT-SUB', yearly: true, width: 6 },
  'subscription-receipts': { prefix: 'GHT-RCT', yearly: true, width: 6 },
  'collection-receipts': { prefix: 'GHT-CASH', yearly: true, width: 6 },
  proformas: { prefix: 'PRO', yearly: true, width: 6 },
  invoices: { prefix: 'INV', yearly: true, width: 5 },
  customers: { prefix: 'CUS', yearly: false, width: 5 },
  projects: { prefix: 'PRJ', yearly: true, width: 4 },
  tasks: { prefix: 'TSK', yearly: false, width: 5 },
  quotations: { prefix: 'QUO', yearly: true, width: 4 },
  'purchase-orders': { prefix: 'PUR', yearly: true, width: 4 },
  payslips: { prefix: 'PSL', yearly: true, width: 5 },
};

/**
 * Allocates the next number with a single atomic upsert. Inside a serializable
 * transaction a concurrent allocation conflicts and the whole command retries,
 * so a number is never issued twice and a rolled-back command does not leave a
 * half-written record behind.
 */
export async function nextNumber(
  tx: Prisma.TransactionClient,
  organizationId: string,
  module: string,
  now = new Date(),
): Promise<string> {
  const format = NUMBER_FORMATS[module];
  if (!format) throw new Error(`No numbering format for ${module}`);
  const year = now.getUTCFullYear();
  const key = format.yearly ? `${format.prefix}-${year}` : format.prefix;
  return allocate(tx, organizationId, key, format.width);
}
async function allocate(
  tx: Prisma.TransactionClient,
  organizationId: string,
  key: string,
  width: number,
) {
  const [row] = await tx.$queryRaw<{ value: number }[]>`
    INSERT INTO "NumberSequence" ("organizationId", "key", "value", "updatedAt")
    VALUES (${organizationId}::uuid, ${key}, 1, now())
    ON CONFLICT ("organizationId", "key")
    DO UPDATE SET "value" = "NumberSequence"."value" + 1, "updatedAt" = now()
    RETURNING "value"`;
  return `${key}-${String(row.value).padStart(width, '0')}`;
}

/** Company-chosen prefix, e.g. FAC or FAC-KAL for an establishment. */
export const SCHEME_PREFIX = /^[A-Z0-9]{1,8}(-[A-Z0-9]{1,8})?$/;
/** Prefixes already allocated by Operix; sharing one would mix two sequences. */
export const RESERVED_PREFIXES = new Set([
  ...Object.values(NUMBER_FORMATS).map((f) => f.prefix),
  'RCT',
]);
export const yearIn = (timezone: string, now = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric' }).format(now);

/**
 * Official number of a quotation, pro forma, invoice or payment receipt. The company
 * scheme applies when one is configured (establishment first); otherwise `fallback`
 * keeps the numbering the company already uses. Same atomic allocation in both cases.
 */
export async function documentNumber(
  tx: Prisma.TransactionClient,
  organization: { id: string; timezone: string },
  kind: 'quotation' | 'proforma' | 'invoice' | 'payment_receipt',
  branchId: string | null | undefined,
  fallback: () => Promise<string> | string,
): Promise<string> {
  const schemes = await tx.documentNumberScheme.findMany({
    where: {
      organizationId: organization.id,
      kind,
      OR: [{ branchId: null }, ...(branchId ? [{ branchId }] : [])],
    },
  });
  const scheme = schemes.find((s) => s.branchId) ?? schemes[0];
  if (!scheme) return fallback();
  return allocate(tx, organization.id, `${scheme.prefix}-${yearIn(organization.timezone)}`, 6);
}
/** Continues an existing paper or external series. A sequence can only move forward. */
export async function raiseSequence(
  tx: Prisma.TransactionClient,
  organizationId: string,
  key: string,
  last: number,
): Promise<boolean> {
  const rows = await tx.$queryRaw<{ value: number }[]>`
    INSERT INTO "NumberSequence" ("organizationId", "key", "value", "updatedAt")
    VALUES (${organizationId}::uuid, ${key}, ${last}, now())
    ON CONFLICT ("organizationId", "key")
    DO UPDATE SET "value" = ${last}, "updatedAt" = now()
    WHERE "NumberSequence"."value" <= ${last}
    RETURNING "value"`;
  return rows.length === 1;
}
