import { defineConfig, devices } from "@playwright/test";
import { randomBytes } from "node:crypto";
process.env.OPERIX_BROWSER_MODULE_ALLOWLIST =
  "core,crm,sales,projects,finance,documents,platform";
process.env.OPERIX_PAYMENT_EVIDENCE_KEY = randomBytes(32).toString("base64");
process.env.OPERIX_BROWSER_PRODUCTION_CSP = "1";
export default defineConfig({
  testDir: "e2e",
  testMatch: "studio.spec.mjs",
  globalSetup: "./e2e/global-setup.mjs",
  workers: 1,
  timeout: 180000,
  expect: { timeout: 10000 },
  reporter: "list",
  use: {
    ...devices["Desktop Chrome"],
    actionTimeout: 15000,
    screenshot: "only-on-failure",
    ...(process.env.CI ? {} : { channel: "msedge" }),
  },
});
