import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { state } from './support.mjs';
const { web } = state();

// Revealed values must never enter traces, automatic captures, assertions, or reports.
test.use({ trace: 'off', screenshot: 'off', video: 'off' });
test.afterEach(async ({ page }) => {
  await page.evaluate(() => {
    for (const input of document.querySelectorAll('input')) {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }).catch(() => {});
});
const fingerprint = (input) => input.evaluate(async (el) => Array.from(new Uint8Array(
  await crypto.subtle.digest('SHA-256', new TextEncoder().encode(el.value)),
)).join(','));
async function enterSecrets(page, mode = 'valid') {
  // Generate and enter synthetic values inside the browser; no password crosses the test protocol.
  await page.evaluate((mode) => {
    const inputs = [...document.querySelectorAll('.px-password input')];
    const secret = Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, '0')).join('');
    inputs.forEach((input, index) => {
      const value = mode === 'short' ? secret.slice(0, 5) : mode === 'mismatch' && index === 1 ? secret + 'x' : secret;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }, mode);
}
async function checkToggle(input) {
  const field = input.locator('..');
  await expect(input).toHaveAttribute('type', 'password');
  const before = await fingerprint(input);
  const bounds = await input.boundingBox();
  const show = field.getByRole('button', { name: 'Show password', exact: true });
  await input.focus();
  await input.press('Tab');
  await expect(show).toBeFocused();
  expect(await show.evaluate((el) => getComputedStyle(el).outlineStyle !== 'none')).toBe(true);
  await show.press('Enter');
  await expect(input).toHaveAttribute('type', 'text');
  const revealedBounds = await input.boundingBox();
  expect(revealedBounds.width === bounds.width && revealedBounds.height === bounds.height).toBe(true);
  await expect(field.locator('svg.lucide-eye-off')).toHaveCount(1);
  expect((await fingerprint(input)) === before).toBe(true);
  await field.getByRole('button', { name: 'Hide password', exact: true }).press('Space');
  await expect(input).toHaveAttribute('type', 'password');
  await expect(field.locator('svg.lucide-eye')).toHaveCount(1);
  expect((await fingerprint(input)) === before).toBe(true);
}
async function capture(page, name) {
  mkdirSync('e2e/evidence/password-visibility', { recursive: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  // Redact the entire text area while leaving the eye button visible for visual QA.
  await page.locator('.px-password').evaluateAll((fields) => fields.forEach((field) => {
    const mask = document.createElement('span');
    mask.className = 'px-password-capture-mask';
    mask.style.cssText = 'position:absolute;left:2px;right:48px;top:2px;bottom:2px;pointer-events:none';
    field.append(mask);
  }));
  try {
    await page.screenshot({ path: `e2e/evidence/password-visibility/${name}.png`,
      mask: [page.locator('input:not(.px-password input), .px-password-capture-mask')],
      animations: 'disabled', fullPage: true });
  } finally {
    await page.locator('.px-password-capture-mask').evaluateAll((masks) => masks.forEach((mask) => mask.remove()));
  }
}
for (const [layout, width, height] of [['desktop', 1365, 900], ['mobile', 390, 844]]) {
  test.describe(layout, () => {
    test.beforeEach(async ({ page }) => {
      await page.addInitScript(()=>localStorage.setItem('operix.locale','en'));
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ reducedMotion: 'reduce' });
    });
    for (const route of ['accept-invite', 'reset-password']) test(`${route}: independent toggles and validation`, async ({ page }) => {
      let submissions = 0;
      await page.route('**/api/v1/auth/**', async (route) => {
        submissions++;
        await route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ message: 'Synthetic expired link' }) });
      });
      await page.goto(`${web}/${route}?token=synthetic-visibility-only`);
      const password = page.getByLabel('New password', { exact: true });
      const confirm = page.getByLabel('Confirm password', { exact: true });
      await expect(password).toHaveAttribute('type', 'password');
      await expect(confirm).toHaveAttribute('type', 'password');
      await expect(password).toHaveAttribute('minlength', '12');
      await expect(confirm).toHaveAttribute('minlength', '12');
      if (route === 'accept-invite') {
        await page.getByLabel('First name').fill('Synthetic');
        await page.getByLabel('Last name').fill('Tester');
      }
      await enterSecrets(page);
      await checkToggle(password);
      await expect(confirm).toHaveAttribute('type', 'password');
      await password.locator('..').getByRole('button', { name: 'Show password', exact: true }).click();
      await expect(confirm).toHaveAttribute('type', 'password');
      await checkToggle(confirm);
      await expect(password).toHaveAttribute('type', 'text');
      await confirm.locator('..').getByRole('button', { name: 'Show password', exact: true }).click();
      await capture(page, `${layout}-${route}-revealed-masked`);
      expect(submissions).toBe(0); // Toggle buttons never submit.
      const submit = page.getByRole('button', { name: route === 'accept-invite' ? 'Activate account' : 'Save new password', exact: true });
      await enterSecrets(page, 'short');
      await password.press('End');
      await password.press('Backspace');
      await confirm.press('End');
      await confirm.press('Backspace');
      expect(await password.evaluate((el) => el.validity.tooShort)).toBe(true);
      await submit.click();
      expect(submissions).toBe(0);
      await enterSecrets(page, 'mismatch');
      await submit.click();
      await expect(page.getByRole('alert')).toBeVisible();
      expect(submissions).toBe(0);
      await enterSecrets(page);
      await submit.click();
      await expect.poll(() => submissions).toBe(1);
      await expect(page.getByRole('alert')).toBeVisible();
    });
    test('login password toggle preserves validation and value', async ({ page }) => {
      let submissions = 0;
      await page.route('**/api/v1/auth/login', async (route) => { submissions++; await route.fulfill({ status: 401, contentType: 'application/json', body: '{"message":"Invalid credentials"}' }); });
      await page.goto(`${web}/login`);
      const input = page.getByLabel('Password', { exact: true });
      await page.getByLabel('Work email').fill('synthetic@visibility.test');
      await enterSecrets(page);
      await checkToggle(input);
      await expect(input).toHaveAttribute('minlength', '8');
      expect(submissions).toBe(0);
      await input.locator('..').getByRole('button', { name: 'Show password', exact: true }).click();
      await capture(page, `${layout}-login-revealed-masked`);
      await page.getByRole('button', { name: 'Sign in', exact: true }).click();
      await expect.poll(() => submissions).toBe(1);
    });
    test('account security password fields use the same toggle', async ({ page }) => {
      const profile = { user: { id: 'synthetic', firstName: 'Synthetic', lastName: 'Tester', mfaEnabled: true }, organization: { id: 'synthetic', name: 'Synthetic UI test' }, role: { id: 'synthetic', name: 'Employee' }, permissions: [], branches: [], branchIds: [], enabledModules: [] };
      await page.route('**/api/v1/auth/me', (route) => route.fulfill({ json: profile }));
      await page.goto(web);
      await page.evaluate((profile) => localStorage.setItem('operix.pilot.session', JSON.stringify({ ...profile, accessToken: 'synthetic-ui-only' })), profile);
      await page.goto(`${web}/account`);
      await page.getByRole('button', { name: 'Move to a new phone', exact: true }).click();
      const input = page.getByLabel('Password', { exact: true });
      await enterSecrets(page);
      await checkToggle(input);
      await capture(page, `${layout}-account-masked`);
      await page.reload();
      await page.getByRole('button', { name: 'Turn off', exact: true }).click();
      await enterSecrets(page);
      await checkToggle(page.getByLabel('Password', { exact: true }));
    });
  });
}
