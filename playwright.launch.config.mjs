import { defineConfig, devices } from "@playwright/test";
import { randomBytes } from "node:crypto";
process.env.OPERIX_BROWSER_MODULE_ALLOWLIST =
  "core,crm,sales,projects,finance,documents,inventory,procurement,platform";
process.env.OPERIX_PAYMENT_EVIDENCE_KEY = randomBytes(32).toString("base64");
export default defineConfig({
  testDir: "e2e",
  testMatch: "launch.spec.mjs",
  globalSetup: "./e2e/global-setup.mjs",
  workers: 1,
  timeout: 120000,
  reporter: "list",
  use: {
    ...devices["Desktop Chrome"],
    actionTimeout: 15000,
    trace: "off",
    screenshot: "only-on-failure",
    ...(process.env.CI ? {} : { channel: "msedge" }),
  },
});
