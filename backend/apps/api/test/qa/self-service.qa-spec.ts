import { beforeAll, describe, expect, it } from 'vitest';
import { buildWorld, call, createActor, db, uid, type Actor, type World } from './harness';

/**
 * Employee self-service: each person reads their own attendance and issued
 * paystubs, and nobody else's. One shared world keeps the login budget low.
 */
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
    const subscription = await db().subscription.create({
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
    // Later tests in this file use Atlas on its usual terms.
    await db().subscription.delete({ where: { id: subscription.id } });
    await db().subscriptionPlan.delete({ where: { id: plan.id } });
    expect((await call(w.a.atlasEmployee, 'GET', `${PATH}?month=2026-03`)).status).toBe(200);
  });
});

// ------------------------------------------------------------------ paystubs
/** HR enters finished paystubs, finance or the owner issues them, employees read their own. */
let seq = 0;
const body = (userId: string, extra: Record<string, unknown> = {}) => {
  const month = String((seq++ % 12) + 1).padStart(2, '0');
  const year = 2020 + Math.floor(seq / 12);
  return {
    userId,
    periodStart: `${year}-${month}-01`,
    periodEnd: `${year}-${month}-28`,
    payDate: `${year}-${month}-28`,
    currency: 'GNF',
    earnings: [{ label: 'Salaire de base', amount: '2500000' }],
    deductions: [{ label: 'Avance', amount: '300000' }],
    ...extra,
  };
};
const draft = async (person: Actor, extra = {}) => {
  const res = await call(w.a.hr, 'POST', '/payslips', body(person.userId, extra));
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body;
};
const issued = async (person: Actor) => {
  const slip = await draft(person);
  expect((await call(w.a.finance, 'POST', `/payslips/${slip.id}/issue`)).status).toBe(201);
  return slip;
};
const ids = (res: { body: { data: { id: string }[] } }) => res.body.data.map((s) => s.id);

describe('Employee paystubs', () => {
  it('hides a draft until it is issued, then shows the exact document', async () => {
    const slip = await draft(w.a.employee);
    expect(slip.status).toBe('DRAFT');
    expect(ids(await call(w.a.employee, 'GET', '/payslips/mine'))).not.toContain(slip.id);
    expect((await call(w.a.employee, 'GET', `/payslips/mine/${slip.id}`)).status).toBe(404);
    // HR prepares; issuing needs the separate approval permission.
    expect((await call(w.a.hr, 'POST', `/payslips/${slip.id}/issue`)).status).toBe(403);
    expect((await call(w.a.finance, 'POST', `/payslips/${slip.id}/issue`)).status).toBe(201);
    expect(ids(await call(w.a.employee, 'GET', '/payslips/mine'))).toContain(slip.id);
    const mine = await call(w.a.employee, 'GET', `/payslips/mine/${slip.id}`);
    expect(mine.status).toBe(200);
    expect(mine.body).toMatchObject({
      number: slip.number,
      gross: '2500000',
      totalDeductions: '300000',
      net: '2200000',
    });
    expect(JSON.stringify(mine.body)).not.toMatch(/createdBy|issuedBy|withdrawnReason/);
  });

  it('denies a colleague in the same company, by any ID or parameter', async () => {
    const slip = await issued(w.a.employee);
    expect((await call(w.a.employee2, 'GET', `/payslips/mine/${slip.id}`)).status).toBe(404);
    expect((await call(w.a.employee2, 'GET', `/payslips/${slip.id}`)).status).toBe(403);
    expect((await call(w.a.employee2, 'GET', '/payslips')).status).toBe(403);
    expect((await call(w.a.employee2, 'GET', '/payslips/people')).status).toBe(403);
    expect((await call(w.a.employee2, 'GET', `/records/payslips/${slip.id}`)).status).toBe(403);
    expect(
      ids(await call(w.a.employee2, 'GET', `/payslips/mine?userId=${w.a.employee.userId}`)),
    ).not.toContain(slip.id);
  });

  it('denies another company, including its payroll administrators', async () => {
    const slip = await issued(w.a.employee);
    const atlasOwner = await createActor(w.atlas, 'company_owner', { alias: 'atlasOwner' });
    expect((await call(w.a.atlasEmployee, 'GET', `/payslips/mine/${slip.id}`)).status).toBe(404);
    expect((await call(atlasOwner, 'GET', `/payslips/${slip.id}`)).status).toBe(404);
    expect((await call(atlasOwner, 'POST', `/payslips/${slip.id}/issue`)).status).toBe(404);
    expect(ids(await call(atlasOwner, 'GET', '/payslips'))).toEqual([]);
    expect((await call(atlasOwner, 'POST', '/payslips', body(w.a.employee.userId))).status).toBe(
      400,
    );
    expect(
      (
        await call(w.a.employee, 'GET', `/payslips/mine/${slip.id}`, undefined, {
          orgId: w.atlas.id,
        })
      ).status,
    ).toBe(403);
  });

  it('lets an employee read but never write', async () => {
    const slip = await issued(w.a.employee);
    const e = w.a.employee;
    expect((await call(e, 'POST', '/payslips', body(e.userId))).status).toBe(403);
    expect((await call(e, 'PUT', `/payslips/${slip.id}`, body(e.userId))).status).toBe(403);
    expect((await call(e, 'POST', `/payslips/${slip.id}/issue`)).status).toBe(403);
    expect(
      (await call(e, 'POST', `/payslips/${slip.id}/withdraw`, { reason: 'not allowed' })).status,
    ).toBe(403);
  });

  it('gives an account with no employee profile an empty list, then its own paystub', async () => {
    const unlinked = await createActor(w.ght, 'employee', { alias: 'noprofile', branches: ['GN'] });
    const empty = await call(unlinked, 'GET', '/payslips/mine');
    expect(empty.status).toBe(200);
    expect(empty.body).toEqual({ data: [] });
    const slip = await issued(unlinked);
    expect(ids(await call(unlinked, 'GET', '/payslips/mine'))).toEqual([slip.id]);
  });

  it('shows managers with payroll rights only their own under "mine"', async () => {
    await issued(w.a.employee);
    expect(ids(await call(w.a.hr, 'GET', '/payslips/mine'))).toEqual([]);
    expect(ids(await call(w.a.accountant, 'GET', '/payslips/mine'))).toEqual([]);
    expect((await call(w.a.accountant, 'GET', '/payslips')).status).toBe(403);
    expect((await call(w.a.branchManager, 'GET', '/payslips')).status).toBe(403);
    expect((await call(w.a.customer, 'GET', '/payslips/mine')).status).toBe(403);
    expect((await call(null, 'GET', '/payslips/mine')).status).toBe(401);
  });
});

describe('Preparing paystubs', () => {
  it('locks an issued paystub; withdrawing hides it and frees the period', async () => {
    const input = body(w.a.employee2.userId);
    const slip = (await call(w.a.hr, 'POST', '/payslips', input)).body;
    const edited = await call(w.a.hr, 'PUT', `/payslips/${slip.id}`, {
      ...input,
      deductions: [],
    });
    expect(edited.status).toBe(200);
    expect(edited.body.net).toBe('2500000');
    expect((await call(w.a.hr, 'POST', '/payslips', input)).status).toBe(409);
    await call(w.a.finance, 'POST', `/payslips/${slip.id}/issue`);
    expect((await call(w.a.hr, 'PUT', `/payslips/${slip.id}`, input)).status).toBe(400);
    const reason = { reason: 'Wrong amount entered' };
    expect((await call(w.a.hr, 'POST', `/payslips/${slip.id}/withdraw`, reason)).status).toBe(403);
    expect((await call(w.a.finance, 'POST', `/payslips/${slip.id}/withdraw`, reason)).status).toBe(
      201,
    );
    expect((await call(w.a.employee2, 'GET', `/payslips/mine/${slip.id}`)).status).toBe(404);
    expect((await call(w.a.finance, 'POST', `/payslips/${slip.id}/issue`)).status).toBe(400);
    expect((await call(w.a.hr, 'POST', '/payslips', input)).status).toBe(201);
  });

  it('rejects customers, strangers, bad dates, fractions of a franc and negative pay', async () => {
    const e = w.a.employee.userId;
    for (const bad of [
      body(w.a.customer.userId),
      body(uid()),
      body(w.a.atlasEmployee.userId),
      body(e, { periodStart: '2031-02-10', periodEnd: '2031-02-01' }),
      body(e, { earnings: [] }),
      body(e, { earnings: [{ label: 'Salaire', amount: '10.5' }] }),
      body(e, { deductions: [{ label: 'Avance', amount: '9999999' }] }),
      body(e, { net: '1' }),
    ])
      expect((await call(w.a.hr, 'POST', '/payslips', bad)).status, JSON.stringify(bad)).toBe(400);
  });

  it('keeps a branch-limited payroll person inside their branch', async () => {
    const hqSlip = await issued(w.a.employee);
    const gnHr = await createActor(w.ght, 'hr_manager', { alias: 'gnHr', branches: ['GN'] });
    const people = await call(gnHr, 'GET', '/payslips/people');
    expect(people.body.map((p: { userId: string }) => p.userId)).not.toContain(w.a.employee.userId);
    expect((await call(gnHr, 'GET', `/payslips/${hqSlip.id}`)).status).toBe(404);
    expect((await call(gnHr, 'POST', '/payslips', body(w.a.employee.userId))).status).toBe(400);
  });

  it('audits each step without recording amounts', async () => {
    const slip = await issued(w.a.employee);
    const logs = await db().auditLog.findMany({ where: { resourceId: slip.id } });
    expect(logs.map((l) => l.action).sort()).toEqual(['PAYSLIP_CREATED', 'PAYSLIP_ISSUED']);
    expect(JSON.stringify(logs)).not.toContain('2500000');
  });

  it('closes when the payroll module is off', async () => {
    const module = await db().module.findUniqueOrThrow({ where: { key: 'payroll' } });
    const where = { organizationId_moduleId: { organizationId: w.atlas.id, moduleId: module.id } };
    await db().organizationModule.update({ where, data: { enabled: false } });
    expect((await call(w.a.atlasEmployee, 'GET', '/payslips/mine')).status).toBe(403);
  });
});
