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
let org, branch, aminata, ibrahima, month;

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
  const definition = getSystemRole('employee');
  const role = await db.role.create({
    data: {
      organizationId: org.id, name: definition.name, systemKey: definition.key,
      dataScope: definition.dataScope, permissions: definition.permissions,
    },
  });
  const person = async (firstName) => {
    const user = await db.user.create({
      data: { email: `${firstName.toLowerCase()}.${run}@browser.test`, firstName, lastName: 'Synthetic', passwordHash: await argon2.hash(password) },
    });
    await db.organizationUser.create({ data: { organizationId: org.id, userId: user.id, roleId: role.id, branchIds: [branch.id] } });
    return user;
  };
  aminata = await person('Aminata');
  ibrahima = await person('Ibrahima');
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
