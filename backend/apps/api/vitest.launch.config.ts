import { defineConfig } from 'vitest/config';
import { randomBytes } from 'node:crypto';
process.env.MAIL_DRIVER = 'smtp';
process.env.SMTP_HOST = '127.0.0.1';
process.env.SMTP_PORT = process.env.TEST_SMTP_PORT ?? '1025';
process.env.MAIL_FROM = 'Operix synthetic launch <no-reply@operix.test>';
process.env.OPERIX_PAYMENT_EVIDENCE_KEY = randomBytes(32).toString('base64');
process.env.OPERIX_MODULE_ALLOWLIST = '';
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
