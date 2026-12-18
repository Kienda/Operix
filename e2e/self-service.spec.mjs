import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { randomBytes, randomUUID } from 'node:crypto';
import { state, watchPage } from './support.mjs';

const env = state();
const req = createRequire(resolve('backend/apps/api/package.json'));
const { PrismaClient } = req('@operix/database');
const { getSystemRole } = req('@operix/permissions');
const argon2 = req('argon2');
const url = new URL(process.env.TEST_DATABASE_URL ?? parseEnv(readFileSync('backend/.env', 'utf8')).DATABASE_URL);
if (!['localhost', '127.0.0.1'].includes(url.hostname) || !/^browser_test_[a-f0-9]{32}$/.test(env.schema))
  throw Error('Disposable local schema required');
url.searchParams.set('schema', env.schema);
const db = new PrismaClient({ datasourceUrl: url.toString() });
test.afterAll(() => db.$disconnect());

const password = `Synthetic-${randomBytes(16).toString('hex')}`;
let org, branch, aminata, ibrahima, hr, finance, month, issuedSlip, draftSlip;

test.beforeAll(async () => {
  const run = randomUUID();
  org = await db.organization.create({
    data: { name: 'SYNTHETIC Conakry Services', slug: `self-service-${run}`, status: 'ACTIVE', timezone: 'Africa/Conakry' },
  });
  for (const module of await db.module.findMany())
    await db.organizationModule.create({ data: { organizationId: org.id, moduleId: module.id } });
  branch = await db.branch.create({
    data: { organizationId: org.id, name: 'Conakry', code: 'GN', country: 'GN', currency: 'GNF', timezone: 'Africa/Conakry' },
  });
  const makeRole = (key) => {
    const definition = getSystemRole(key);
    return db.role.create({
      data: {
        organizationId: org.id, name: definition.name, systemKey: definition.key,
        dataScope: definition.dataScope, permissions: definition.permissions,
      },
    });
  };
  const role = await makeRole('employee');
  const person = async (firstName, personRole = role) => {
    const user = await db.user.create({
      data: { email: `${firstName.toLowerCase()}.${run}@browser.test`, firstName, lastName: 'Synthetic', passwordHash: await argon2.hash(password) },
    });
    await db.organizationUser.create({ data: { organizationId: org.id, userId: user.id, roleId: personRole.id, branchIds: [branch.id] } });
    return user;
  };
  aminata = await person('Aminata');
  ibrahima = await person('Ibrahima');
  hr = await person('Mariama', await makeRole('hr_manager'));
  finance = await person('Ousmane', await makeRole('finance_manager'));
  const slip = (number, status, start, end, net) =>
    db.businessRecord.create({
      data: {
        organizationId: org.id, branchId: branch.id, module: 'payslips', type: 'payslip', status,
        name: 'Aminata Synthetic', number,
        data: {
          userId: aminata.id, periodStart: start, periodEnd: end, payDate: end, currency: 'GNF',
          earnings: [{ label: 'Salaire de base', amount: '2500000' }, { label: 'Prime de transport', amount: '150000' }],
          deductions: [{ label: 'Avance sur salaire', amount: String(2650000 - net) }],
          gross: '2650000', totalDeductions: String(2650000 - net), net: String(net), notes: null,
        },
        createdBy: hr.id, updatedBy: hr.id,
      },
    });
  issuedSlip = await slip('SYN-PSL-1', 'APPROVED', '2026-10-01', '2026-10-31', 2350000);
  draftSlip = await slip('SYN-PSL-2', 'DRAFT', '2026-11-01', '2026-11-30', 2400000);
  month = new Date().toISOString().slice(0, 7);
  const shift = (user, hours, minutes, status, extra = {}) => {
    const at = new Date(`${month}-01T${hours}:00Z`);
    return db.businessRecord.create({
      data: {
        organizationId: org.id, branchId: branch.id, module: 'attendance', type: 'shift', name: 'Shift', status,
        data: {
          checkIn: { capturedAt: at.toISOString(), geofenceResult: 'inside' },
          checkOut: { capturedAt: new Date(at.getTime() + minutes * 60000).toISOString() },
          durationMinutes: minutes, ...extra,
        },
        createdBy: user.id, updatedBy: user.id, createdAt: at,
      },
    });
  };
  await shift(aminata, '08:05', 245, 'COMPLETED');
  await shift(aminata, '14:00', 180, 'PENDING');
});

const signIn = async (page, user, language) => {
  await page.addInitScript((value) => localStorage.setItem('operix.locale', value), language);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`${env.web}/login`);
  await page.locator('input[type=email]').fill(user.email);
  await page.locator('input[type=password]').fill(password);
  await page.locator('form button[type=submit], form button.px-btn-primary').first().click();
  await expect(page.locator('.px-role-menu')).toBeVisible();
};

test('French, phone: an employee opens their own attendance from the menu', async ({ page }) => {
  const problems = [];
  watchPage(page, problems);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, aminata, 'fr');
  await page.getByRole('button', { name: 'Ouvrir le menu' }).click();
  await page.getByRole('navigation').getByRole('link', { name: 'Mes présences', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Mes présences', level: 1 })).toBeVisible();
  await expect(page.locator('.px-table tbody tr')).toHaveCount(2);
  await expect(page.locator('.px-metric', { hasText: 'Heures enregistrées' })).toContainText('7 h 05 min');
  await expect(page.locator('.px-metric', { hasText: 'Jours enregistrés' }).locator('strong')).toHaveText('1');
  await expect(page.locator('.px-table').getByText('En attente de validation')).toBeVisible();
  await expect(page.locator('.px-table')).toContainText('08:05');
  await expect(page.locator('.px-table')).toContainText('12:10');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  mkdirSync('e2e/evidence/self-service', { recursive: true });
  await page.screenshot({ path: 'e2e/evidence/self-service/attendance-mobile-fr.png', fullPage: true });
  expect(problems).toEqual([]);
});

test('English, desktop: month filter and empty month', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, aminata, 'en');
  await page.goto(`${env.web}/my-attendance`);
  await expect(page.locator('.px-table tbody tr')).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Next month' })).toBeDisabled();
  mkdirSync('e2e/evidence/self-service', { recursive: true });
  await page.screenshot({ path: 'e2e/evidence/self-service/attendance-desktop-en.png', fullPage: true });
  await page.getByRole('button', { name: 'Previous month' }).click();
  await expect(page.getByText(/No attendance is recorded for you in/)).toBeVisible();
  await page.getByLabel('Month', { exact: true }).selectOption(month);
  await expect(page.locator('.px-table tbody tr')).toHaveCount(2);
});

test('a colleague sees an empty month, not someone else\'s shifts', async ({ page }) => {
  await signIn(page, ibrahima, 'en');
  await page.goto(`${env.web}/my-attendance`);
  await expect(page.getByText(/No attendance is recorded for you in/)).toBeVisible();
  await expect(page.locator('.px-table')).toHaveCount(0);
});

test('French, phone: an employee sees only issued paystubs and can print one', async ({ page }) => {
  const problems = [];
  watchPage(page, problems);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, aminata, 'fr');
  await page.getByRole('button', { name: 'Ouvrir le menu' }).click();
  await page.getByRole('navigation').getByRole('link', { name: 'Mes bulletins de paie', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Mes bulletins de paie', level: 1 })).toBeVisible();
  await expect(page.locator('.px-table tbody tr')).toHaveCount(1);
  await expect(page.locator('.px-table')).toContainText('SYN-PSL-1');
  await expect(page.locator('.px-table')).not.toContainText('SYN-PSL-2');
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Bulletins de paie', exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  mkdirSync('e2e/evidence/self-service', { recursive: true });
  await page.screenshot({ path: 'e2e/evidence/self-service/payslips-list-mobile-fr.png', fullPage: true });
  await page.locator('.px-table a').first().click();
  await expect(page.getByRole('heading', { name: 'Bulletin SYN-PSL-1', level: 1 })).toBeVisible();
  await expect(page.locator('.px-payslip')).toContainText('Salaire de base');
  await expect(page.locator('.px-payslip .px-total')).toHaveText(/2\s350\s000 GNF/);
  await expect(page.getByRole('button', { name: 'Imprimer ou enregistrer en PDF' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'e2e/evidence/self-service/payslip-detail-mobile-fr.png', fullPage: true });
  // A draft and a colleague's link give the same "not found" answer.
  await page.goto(`${env.web}/my-payslips/${draftSlip.id}`);
  await expect(page.locator('.px-state-error')).toContainText('Bulletin de paie introuvable');
  expect(problems.filter((p) => !/404/.test(p))).toEqual([]);
});

test('a colleague has an empty list and cannot open the paystub by its link', async ({ page }) => {
  await signIn(page, ibrahima, 'en');
  await page.goto(`${env.web}/my-payslips`);
  await expect(page.getByText('You have no paystub yet.')).toBeVisible();
  await page.goto(`${env.web}/my-payslips/${issuedSlip.id}`);
  await expect(page.locator('.px-state-error')).toContainText('Paystub not found');
  await page.goto(`${env.web}/payslips/${issuedSlip.id}`);
  await expect(page.getByText('This page does not exist or is not available to you.')).toBeVisible();
});

test('English, desktop: HR enters a draft, finance issues it, the employee then sees it', async ({ browser }) => {
  const hrPage = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await signIn(hrPage, hr, 'en');
  await hrPage.goto(`${env.web}/payslips/new`);
  await hrPage.getByLabel('Employee').selectOption({ label: `Ibrahima Synthetic (${ibrahima.email})` });
  await hrPage.getByLabel('Currency').selectOption('GNF');
  await hrPage.getByLabel('Period start').fill('2026-11-01');
  await hrPage.getByLabel('Period end').fill('2026-11-30');
  await hrPage.getByLabel('Pay date').fill('2026-11-30');
  await hrPage.getByLabel('Description').fill('Base salary');
  await hrPage.getByLabel('Amount (GNF)').fill('1800000');
  await hrPage.getByRole('button', { name: 'Add a deduction' }).click();
  await hrPage.getByLabel('Description').nth(1).fill('Advance');
  await hrPage.getByLabel('Amount (GNF)').nth(1).fill('200000');
  await hrPage.screenshot({ path: 'e2e/evidence/self-service/payslip-editor-desktop-en.png', fullPage: true });
  await hrPage.getByRole('button', { name: 'Save draft' }).click();
  await expect(hrPage.getByText('The employee cannot see this draft until it is issued.')).toBeVisible();
  await expect(hrPage.locator('.px-payslip .px-total')).toHaveText('1,600,000 GNF');
  // HR prepares; issuing is for finance or the owner.
  await expect(hrPage.getByRole('button', { name: 'Issue to employee' })).toHaveCount(0);
  const draftUrl = hrPage.url();

  const employee = await (await browser.newContext()).newPage();
  await signIn(employee, ibrahima, 'en');
  await employee.goto(`${env.web}/my-payslips`);
  await expect(employee.getByText('You have no paystub yet.')).toBeVisible();

  const financePage = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await signIn(financePage, finance, 'en');
  await financePage.goto(draftUrl);
  await financePage.getByRole('button', { name: 'Issue to employee' }).click();
  await financePage.getByRole('dialog').getByRole('button', { name: 'Issue to employee' }).click();
  await expect(financePage.getByText('The employee can see this paystub. It can no longer be edited.')).toBeVisible();
  await financePage.screenshot({ path: 'e2e/evidence/self-service/payslip-issued-desktop-en.png', fullPage: true });

  await employee.reload();
  await expect(employee.locator('.px-table tbody tr')).toHaveCount(1);
  await expect(employee.locator('.px-table')).toContainText('1,600,000 GNF');
});
