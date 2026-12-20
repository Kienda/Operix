// Real-browser pilot verification environment:
//   isolated PostgreSQL schema → real bootstrap CLI → compiled API (SMTP → Mailpit)
//   → production build of the pilot frontend served by `vite preview`.
import { spawn, execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { startStack } from '../backend/apps/api/test/support/harness.mjs';

const freePort = () =>
  new Promise((done) => {
    const listener = createServer();
    listener.listen(0, '127.0.0.1', () => {
      const port = listener.address().port;
      listener.close(() => done(port));
    });
  });

export default async function globalSetup() {
  const webPort = await freePort();
  const web = `http://127.0.0.1:${webPort}`;
  const stack = await startStack({
    prefix: 'browser_test',
    env: {
      APP_URL: web,
      CORS_ORIGINS: web,
      OPERIX_MODULE_ALLOWLIST: process.env.OPERIX_BROWSER_MODULE_ALLOWLIST ?? 'core,crm,sales,projects',
      SWAGGER_ENABLED: 'false',
    },
  });
  const run = randomUUID().slice(0, 8);
  const ownerEmail = `owner.${run}@browser.test`;
  stack.cli('dist/cli/bootstrap-pilot.js', ['--owner-email', ownerEmail]);

  const outDir = 'e2e/.dist';
  execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', outDir, '--emptyOutDir'], {
    env: { ...process.env, VITE_API_URL: `${stack.base}/api/v1` },
    stdio: 'pipe',
  });
  if (process.env.OPERIX_BROWSER_PRODUCTION_CSP) {
    // The deployed policy, as a meta tag (which cannot carry frame-ancestors); the API has its own port here.
    const policy = readFileSync('deploy/nginx/security-headers.conf', 'utf8')
      .match(/Content-Security-Policy "([^"]+)"/)[1]
      .replace(/; frame-ancestors [^;]+/, '')
      .replace("connect-src 'self'", `connect-src 'self' ${stack.base}`);
    const page = `${outDir}/index.html`;
    writeFileSync(
      page,
      readFileSync(page, 'utf8').replace('<head>', `<head><meta http-equiv="Content-Security-Policy" content="${policy}">`),
    );
  }
  const preview = spawn(
    process.execPath,
    ['node_modules/vite/bin/vite.js', 'preview', '--outDir', outDir, '--host', '127.0.0.1', '--port', String(webPort), '--strictPort'],
    { stdio: 'pipe', windowsHide: true },
  );
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(web)).ok) break;
    } catch {}
    await delay(100);
  }
  writeFileSync('e2e/.state.json', JSON.stringify({ web, api: stack.base, ownerEmail, run, schema: stack.schema }));
  return async () => {
    preview.kill();
    await stack.stop();
  };
}
