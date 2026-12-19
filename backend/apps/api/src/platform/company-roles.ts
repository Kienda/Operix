import { Injectable, OnModuleInit } from '@nestjs/common';
import type { Prisma } from '@operix/database';
import { getSystemRole } from '@operix/permissions';
import { DatabaseService } from './database.module';
import { logEvent } from './logger';
import type { AuthContext } from '../security/request-context';

/**
 * Staff roles every GHT-managed customer company receives, taken from the
 * system role catalog. A role is offered only when the company can use the
 * capability it exists for, so Starter does not list a stock or project role.
 */
const COMPANY_ROLES: Record<string, { needs?: string; multipleBranches?: boolean }> = {
  company_owner: {},
  company_admin: {},
  accountant: { needs: 'invoices.create' },
  sales_manager: { needs: 'quotations.approve' },
  sales_representative: { needs: 'quotations.create' },
  inventory_manager: { needs: 'inventory.receive' },
  project_manager: { needs: 'projects.create' },
  branch_manager: { multipleBranches: true },
  auditor: {},
  hr_manager: { needs: 'payroll.process' },
  employee: { needs: 'payroll.view_own' },
};

export function companyRoleOffered(ctx: AuthContext, systemKey: string | null) {
  const rule = systemKey ? COMPANY_ROLES[systemKey] : undefined;
  if (!rule) return true;
  if (rule.needs && !ctx.permissions.includes(rule.needs)) return false;
  return !rule.multipleBranches || ctx.entitlementPolicy?.maxBranches !== 1;
}

/** Adds missing catalog roles; existing roles are never changed. */
export async function ensureCompanyRoles(
  tx: Prisma.TransactionClient,
  organizationId: string,
): Promise<number> {
  const existing = await tx.role.findMany({
    where: { organizationId },
    select: { systemKey: true },
  });
  const missing = Object.keys(COMPANY_ROLES).filter(
    (key) => !existing.some((role) => role.systemKey === key),
  );
  if (!missing.length) return 0;
  const { count } = await tx.role.createMany({
    data: missing.map((key) => {
      const role = getSystemRole(key)!;
      return {
        organizationId,
        name: role.name,
        description: role.description,
        systemKey: role.key,
        permissions: [...role.permissions],
        dataScope: role.dataScope,
        isSystem: true,
      };
    }),
    skipDuplicates: true,
  });
  return count;
}

/** Companies onboarded before staff roles existed receive them at startup. */
@Injectable()
export class CompanyRoles implements OnModuleInit {
  constructor(private readonly db: DatabaseService) {}

  async onModuleInit() {
    try {
      await this.backfill();
    } catch {
      // Never keep the API down for this; the next start retries.
      logEvent('error', 'company_roles_backfill_failed');
    }
  }

  async backfill() {
    const companies = await this.db.organization.findMany({
      where: { settings: { path: ['commercial', 'managed'], equals: true } },
      select: { id: true },
    });
    for (const { id } of companies) {
      const created = await ensureCompanyRoles(this.db, id);
      if (created)
        logEvent('info', 'company_roles_created', { organizationId: id, count: created });
    }
  }
}
