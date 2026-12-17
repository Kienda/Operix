import { beforeAll, describe, expect, it } from 'vitest';
import { buildWorld, call, createActor, db, type Actor, type World } from './harness';

/** "My attendance": each person reads their own month, and nobody else's. */
const PATH = '/attendance/mine/month';
let w: World;
let accountant: Actor;
let unlinked: Actor;

const shift = (actor: Actor, at: string, extra: Record<string, unknown> = {}, branchId?: string) =>
  db().businessRecord.create({
    data: {
      organizationId: actor.orgId,
      branchId: branchId ?? actor.branchIds[0] ?? null,
      module: 'attendance',
      type: 'shift',
      name: `Shift ${actor.alias} ${at}`,
      status: 'COMPLETED',
      data: {
        checkIn: { capturedAt: at, latitude: 9.5, longitude: -13.7 },
        checkOut: { capturedAt: new Date(new Date(at).getTime() + 3_600_000).toISOString() },
        durationMinutes: 60,
        ...extra,
      },
      createdBy: actor.userId,
      updatedBy: actor.userId,
      createdAt: new Date(at),
    },
  });

beforeAll(async () => {
  w = await buildWorld();
  accountant = w.a.accountant;
  unlinked = await createActor(w.ght, 'employee', { alias: 'unlinked', branches: ['GN'] });
});

describe('Own attendance by month', () => {
  it('returns only the signed-in person, whatever ID the caller adds', async () => {
    const mine = await shift(w.a.employee, '2026-03-10T14:00:00Z');
    const colleague = await shift(w.a.employee2, '2026-03-10T14:00:00Z');
    const foreign = await shift(w.a.atlasEmployee, '2026-03-10T14:00:00Z');
    for (const suffix of [
      '',
      `&userId=${w.a.employee2.userId}`,
      `&createdBy=${w.a.employee2.userId}`,
      `&employeeId=${w.r.employeeProfileB}`,
      `&organizationId=${w.atlas.id}`,
    ]) {
      const res = await call(w.a.employee, 'GET', `${PATH}?month=2026-03${suffix}`);
      expect(res.status).toBe(200);
      expect(res.body.shifts.map((s: { id: string }) => s.id)).toEqual([mine.id]);
      expect(JSON.stringify(res.body)).not.toContain(colleague.id);
      expect(JSON.stringify(res.body)).not.toContain(foreign.id);
    }
  });

  it('cannot be pointed at another company', async () => {
    const res = await call(w.a.employee, 'GET', `${PATH}?month=2026-03`, undefined, {
      orgId: w.atlas.id,
    });
    expect(res.status).toBe(403);
  });

  it('offers no way to open a colleague shift or the company list', async () => {
    const colleague = await shift(w.a.employee2, '2026-04-10T14:00:00Z');
    expect((await call(w.a.employee, 'GET', '/attendance')).status).toBe(403);
    expect((await call(w.a.employee, 'GET', '/attendance/pending')).status).toBe(403);
    expect((await call(w.a.employee, 'GET', `/attendance/${colleague.id}`)).status).toBe(404);
    expect((await call(w.a.employee, 'GET', `/records/attendance/${colleague.id}`)).status).toBe(
      403,
    );
  });

  it('gives an owner their own days here, not the whole company', async () => {
    const res = await call(w.a.owner, 'GET', `${PATH}?month=2026-03`);
    expect(res.status).toBe(200);
    expect(res.body.shifts).toEqual([]);
  });

  it('works for staff roles that never listed the permission, read-only', async () => {
    const own = await shift(accountant, '2026-03-11T14:00:00Z');
    const res = await call(accountant, 'GET', `${PATH}?month=2026-03`);
    expect(res.status).toBe(200);
    expect(res.body.shifts.map((s: { id: string }) => s.id)).toEqual([own.id]);
    expect((await call(accountant, 'GET', '/attendance')).status).toBe(403);
    expect(
      (
        await call(accountant, 'POST', '/attendance/check-in', {
          latitude: 9.5,
          longitude: -13.7,
          accuracyMeters: 10,
        })
      ).status,
    ).toBe(403);
  });

  it('is closed to portal customers and to anonymous callers', async () => {
    expect((await call(w.a.customer, 'GET', `${PATH}?month=2026-03`)).status).toBe(403);
    expect((await call(null, 'GET', `${PATH}?month=2026-03`)).status).toBe(401);
  });

  it('honours an explicit deny for one person', async () => {
    const denied = await createActor(w.ght, 'employee', {
      alias: 'denied',
      branches: ['HQ'],
      overrides: [{ permission: 'attendance.view_own', effect: 'deny' }],
    });
    expect((await call(denied, 'GET', `${PATH}?month=2026-03`)).status).toBe(403);
  });

  it('needs no employee profile: an unlinked account gets its own, empty month', async () => {
    const res = await call(unlinked, 'GET', `${PATH}?month=2026-03`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      month: '2026-03',
      summary: { days: 0, minutes: 0, awaitingReview: 0 },
      shifts: [],
    });
  });

  it('keeps earlier shifts visible after the person changes branch', async () => {
    const before = await shift(unlinked, '2026-05-05T09:00:00Z', {}, w.HQ);
    const res = await call(unlinked, 'GET', `${PATH}?month=2026-05`);
    expect(res.body.shifts.map((s: { id: string }) => s.id)).toEqual([before.id]);
  });

  it('puts a shift in the month of its work site timezone', async () => {
    // 02:00 UTC on 1 July is still 30 June in New York, but 1 July in Conakry.
    const ny = await shift(w.a.employee, '2026-07-01T02:00:00Z', {}, w.HQ);
    const gn = await shift(w.a.employee, '2026-07-01T02:00:00Z', {}, w.GN);
    const june = await call(w.a.employee, 'GET', `${PATH}?month=2026-06`);
    const july = await call(w.a.employee, 'GET', `${PATH}?month=2026-07`);
    expect(june.body.shifts.map((s: { id: string }) => s.id)).toEqual([ny.id]);
    expect(july.body.shifts.map((s: { id: string }) => s.id)).toEqual([gn.id]);
  });

  it('never returns coordinates and rejects a malformed month', async () => {
    const res = await call(w.a.employee, 'GET', `${PATH}?month=2026-03`);
    expect(JSON.stringify(res.body)).not.toMatch(/latitude|longitude|approvedBy/);
    for (const month of ['', '2026-13', '2026-3', 'x', '2026-03-01'])
      expect((await call(w.a.employee, 'GET', `${PATH}?month=${month}`)).status).toBe(400);
  });

  it('disappears when the company module or the plan does not include it', async () => {
    const module = await db().module.findUniqueOrThrow({ where: { key: 'attendance' } });
    const where = { organizationId_moduleId: { organizationId: w.atlas.id, moduleId: module.id } };
    await db().organizationModule.update({ where, data: { enabled: false } });
    expect((await call(w.a.atlasEmployee, 'GET', `${PATH}?month=2026-03`)).status).toBe(403);
    await db().organizationModule.update({ where, data: { enabled: true } });
    expect((await call(w.a.atlasEmployee, 'GET', `${PATH}?month=2026-03`)).status).toBe(200);
    const plan = await db().subscriptionPlan.create({
      data: {
        key: `qa-no-hr-${Date.now()}`,
        name: 'QA plan without HR',
        sixMonthPrice: '0',
        entitlements: { features: ['documents', 'sales'], maxUsers: null, maxBranches: null },
      } as never,
    });
    await db().subscription.create({
      data: {
        organizationId: w.atlas.id,
        planId: plan.id,
        periodMonths: 6,
        status: 'ACTIVE',
        basePrice: '0',
        effectivePrice: '0',
        currency: 'GNF',
        startsAt: new Date(),
        endsAt: new Date(Date.now() + 30 * 86_400_000),
      },
    });
    expect((await call(w.a.atlasEmployee, 'GET', `${PATH}?month=2026-03`)).status).toBe(403);
  });
});
