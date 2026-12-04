import type { Prisma } from '@operix/database';
import { parseOverrides } from '../security/authorization';
export function canReceiveBillingNotice(member: {
  role: { permissions: string[] } | null;
  assignedRoles: { role: { permissions: string[] } }[];
  permissionOverrides: unknown;
}) {
  try {
    const overrides = parseOverrides(member.permissionOverrides).filter(
      (o) => !o.expiresAt || o.expiresAt > new Date(),
    );
    if (overrides.some((o) => o.permission === 'billing.view' && o.effect === 'deny')) return false;
    return (
      overrides.some((o) => o.permission === 'billing.view' && o.effect === 'allow') ||
      [
        ...(member.role?.permissions ?? []),
        ...member.assignedRoles.flatMap((g) => g.role.permissions),
      ].includes('billing.view')
    );
  } catch {
    return false;
  }
}
/** Reuses notification records; stable numbers deduplicate repeated jobs across API instances. */
export async function subscriptionNotice(
  tx: Prisma.TransactionClient,
  organizationId: string,
  event: string,
  key: string,
  actor: string,
) {
  const members = await tx.organizationUser.findMany({
    where: {
      organizationId,
      status: 'ACTIVE',
      user: { status: 'ACTIVE' },
    },
    select: {
      userId: true,
      permissionOverrides: true,
      role: { select: { permissions: true } },
      assignedRoles: { select: { role: { select: { permissions: true } } } },
    },
    take: 200,
  });
  const result = await tx.businessRecord.createMany({
    skipDuplicates: true,
    data: members.filter(canReceiveBillingNotice).map((m) => ({
      organizationId,
      module: 'notifications',
      type: 'subscription-notice',
      number: `SUB-${key}-${m.userId}`,
      name: event,
      status: 'ACTIVE' as const,
      createdBy: actor,
      updatedBy: actor,
      data: {
        recipientUserId: m.userId,
        event,
        channel: 'in_app',
        emailState: 'PENDING',
        attempts: 0,
      },
    })),
  });
  return result.count;
}
