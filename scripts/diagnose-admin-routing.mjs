// Read-only, anonymous deployment diagnostics. Never accepts credentials, writes
// application records, or treats an anonymous probe as authenticated acceptance.
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';

const origins = [
  'https://operix.globalhightech.com',
  'https://operix-api.globalhightech.com',
];
const paths = [
  '/api/v1/version',
  '/api/v1/admin/system/identity',
  '/api/v1/admin/system/status',
  '/api/v1/platform/launch/companies',
  '/api/v1/platform/plans',
  '/api/v1/platform/plan-presets',
  '/api/v1/platform/launch/plan-catalog',
  '/api/v1/platform/launch/payments',
  '/api/v1/platform/launch/collections',
  '/api/v1/platform/launch/agents',
  '/api/v1/platform/launch/features',
  '/api/v1/platform/launch/revenue',
  '/api/v1/platform/launch/audit',
  '/api/v1/platform/launch/settings',
  '/api/v1/platform/launch/commercial/policy',
  '/api/v1/platform/launch/commercial/leads',
];
const report = {
  observedAt: new Date().toISOString(),
  scope: 'anonymous GET probes; not authenticated workflow acceptance',
  results: [],
};
// Do not inherit the workstation's insecure Node TLS override.
delete process.env.NODE_TLS_REJECT_UNAUTHORIZED;
const browser = await chromium.launch({
  channel: process.env.OPERIX_BROWSER_CHANNEL || 'msedge',
  headless: true,
  args: ['--disable-quic'],
});
const context = await browser.newContext({ ignoreHTTPSErrors: false });
try {
  for (const origin of origins) {
    for (const path of paths) {
      const url = origin + path;
      try {
        const response = await context.request.get(url, {
          timeout: 15000,
          maxRedirects: 0,
        });
        const body = await response.text();
        const contentType = response.headers()['content-type'] || '';
        let json;
        try { json = JSON.parse(body); } catch {}
        let redirectTarget;
        try {
          const location = response.headers().location;
          if (location) {
            const target = new URL(location, url);
            redirectTarget = target.origin + target.pathname;
          }
        } catch {}
        // Store only recognized safe fields/classifications, never arbitrary
        // response bodies, cookies, headers, stack traces or Cloudflare scripts.
        const row = {
          method: 'GET', url, status: response.status(), contentType,
          responseKind: json ? 'json' : /<html|<!doctype/i.test(body) ? 'html' : 'other',
          nginx404: response.status() === 404 && /<center>nginx<\/center>/.test(body),
          nextApplication: /\/_next\//.test(body),
          ...(redirectTarget ? { redirectTarget } : {}),
          ...(json?.error?.code === 'HTTP_401' ? { errorCode: 'HTTP_401' } : {}),
          ...(path.endsWith('/version') && typeof json?.version === 'string'
            ? { version: json.version.slice(0, 50) } : {}),
          expectedStatus: path.endsWith('/version') ? 200 : 401,
        };
        row.passed = row.status === row.expectedStatus && row.responseKind === 'json';
        report.results.push(row);
        console.log(`${row.passed ? 'PASS' : 'FAIL'} GET ${url}: ${row.status} ${row.responseKind}`);
      } catch {
        report.results.push({ method: 'GET', url, passed: false, transportError: true });
        console.log(`FAIL GET ${url}: transport error`);
      }
    }
  }
} finally {
  await context.close();
  await browser.close();
}
report.passed = report.results.filter(r => r.passed).length;
report.failed = report.results.length - report.passed;
const directory = 'e2e/evidence/admin-routing';
mkdirSync(directory, { recursive: true });
writeFileSync(`${directory}/anonymous-probes.json`, JSON.stringify(report, null, 2) + '\n');
console.log(`Anonymous probes: ${report.passed} passed, ${report.failed} failed`);
if (report.failed) process.exitCode = 1;
