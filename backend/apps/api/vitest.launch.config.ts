import { defineConfig } from 'vitest/config';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
process.env.MAIL_DRIVER = 'smtp';
process.env.SMTP_HOST = '127.0.0.1';
process.env.SMTP_PORT = process.env.TEST_SMTP_PORT ?? '1025';
process.env.MAIL_FROM = 'Operix synthetic launch <no-reply@operix.test>';
process.env.OPERIX_PAYMENT_EVIDENCE_KEY = randomBytes(32).toString('base64');
// Plans are tested against the module ceiling that is really deployed.
const ceiling = readFileSync(resolve(__dirname, '../../../deploy/compose.yml'), 'utf8').match(
  /OPERIX_MODULE_ALLOWLIST: (\S+)/,
)?.[1];
if (!ceiling) throw new Error('Deployment module ceiling not found');
process.env.OPERIX_MODULE_ALLOWLIST = ceiling;
process.env.REQUEST_LOGGING = 'false';
export default defineConfig({
  test: {
    include: ['test/launch/**/*.launch-spec.ts'],
    globalSetup: ['test/qa/global-setup.ts'],
    maxWorkers: 1,
    isolate: false,
    fileParallelism: false,
    testTimeout: 60000,
    hookTimeout: 180000,
  },
});
