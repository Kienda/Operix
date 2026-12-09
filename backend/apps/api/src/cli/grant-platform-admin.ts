/**
 * Grant (or revoke) the GHT Platform Super Admin role.
 *
 *   node dist/cli/grant-platform-admin.js --email info@globalhightech.com [--revoke] [--dry-run]
 *
 * The person must already be an active member of the GHT organization (accept
 * the owner invitation from bootstrap-pilot first). The platform role is added
 * as an extra assigned role next to their existing one, so they switch between
 * "Owner" (GHT's own records) and "Platform Super Admin" (plans, subscriptions,
 * commercial inquiries, tenant companies) with the role selector. MFA is
 * required for the platform role. Idempotent; every change is audited.
 */
import 'reflect-metadata';
import { PrismaClient, type Prisma } from '@operix/database';
import { getSystemRole } from '@operix/permissions';

const ORG_SLUG = process.env.GHT_ORG_SLUG ?? 'global-high-tech';
const ROLE_KEY = 'platform_super_admin';

function arg(name: string) {
  const index = process.argv.indexOf(`--${name}`);
  return index > -1 ? process.argv[index + 1] : undefined;
}

class DryRun extends Error {}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const revoke = process.argv.includes('--revoke');
  const email = arg('email')?.trim().toLowerCase();
  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
    throw new Error('Pass --email <address of an active GHT member>');
  const definition = getSystemRole(ROLE_KEY);
  if (!definition) throw new Error(`${ROLE_KEY} is missing from the role catalog`);

  const db = new PrismaClient();
  const plan: string[] = [];
  try {
    await db.$transaction(
      async (tx: Prisma.TransactionClient) => {
        const organization = await tx.organization.findUnique({ where: { slug: ORG_SLUG } });
        if (!organization)
          throw new Error(`Organization ${ORG_SLUG} not found; run bootstrap-pilot`);
        const user = await tx.user.findUnique({ where: { email } });
        const member = user
          ? await tx.organizationUser.findUnique({
              where: {
                organizationId_userId: { organizationId: organization.id, userId: user.id },
              },
            })
          : null;
        if (!user || !member || member.status !== 'ACTIVE' || user.status !== 'ACTIVE')
          throw new Error(
            `${email} is not an active member of ${organization.name}. Accept the owner invitation first.`,
          );

        const role = await tx.role.upsert({
          where: {
            organizationId_name: { organizationId: organization.id, name: definition.name },
          },
          update: {
            permissions: definition.permissions,
            systemKey: definition.key,
            dataScope: definition.dataScope,
            isSystem: true,
          },
          create: {
            organizationId: organization.id,
            name: definition.name,
            description: definition.description,
            permissions: definition.permissions,
            systemKey: definition.key,
            dataScope: definition.dataScope,
            isSystem: true,
          },
        });
        plan.push(`Role ${role.name} [${ROLE_KEY}, ${definition.permissions.length} permissions]`);

        // The platform role always requires MFA.
        const settings = (organization.settings ?? {}) as Record<string, Record<string, unknown>>;
        const security = settings.security ?? {};
        const required = Array.isArray(security.mfaRequiredRoleKeys)
          ? (security.mfaRequiredRoleKeys as string[])
          : [];
        if (!required.includes(ROLE_KEY)) {
          await tx.organization.update({
            where: { id: organization.id },
            data: {
              settings: {
                ...settings,
                security: { ...security, mfaRequiredRoleKeys: [...required, ROLE_KEY] },
              } as Prisma.InputJsonObject,
            },
          });
          plan.push(`MFA now required for ${ROLE_KEY}`);
        }

        if (revoke) {
          if (member.roleId === role.id)
            throw new Error('Platform Super Admin is this member’s primary role; change it first');
          const removed = await tx.membershipRole.deleteMany({
            where: { organizationId: organization.id, membershipId: member.id, roleId: role.id },
          });
          // Any session currently acting as platform admin falls back to the primary role.
          await tx.session.updateMany({
            where: { userId: user.id, organizationId: organization.id, activeRoleId: role.id },
            data: { activeRoleId: null },
          });
          plan.push(
            removed.count ? `Revoked ${role.name} from ${email}` : `${email} did not hold it`,
          );
        } else {
          await tx.membershipRole.upsert({
            where: { membershipId_roleId: { membershipId: member.id, roleId: role.id } },
            create: { organizationId: organization.id, membershipId: member.id, roleId: role.id },
            update: {},
          });
          plan.push(`Granted ${role.name} to ${email} (switch to it with the role selector)`);
        }

        await tx.auditLog.create({
          data: {
            organizationId: organization.id,
            action: revoke ? 'PLATFORM_ADMIN_REVOKED' : 'PLATFORM_ADMIN_GRANTED',
            resource: 'membership',
            resourceId: member.id,
            after: { email, roleKey: ROLE_KEY },
          },
        });
        if (dryRun) throw new DryRun();
      },
      { timeout: 60_000 },
    );
  } catch (error) {
    if (!(error instanceof DryRun)) throw error;
    plan.push('DRY RUN: rolled back, nothing was written');
  } finally {
    await db.$disconnect();
  }
  for (const line of plan) console.log(`- ${line}`);
}

main().catch((error: Error) => {
  console.error(`Grant failed: ${error.message}`);
  process.exit(1);
});
