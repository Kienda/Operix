import { defineConfig, devices } from "@playwright/test";
import { randomBytes } from "node:crypto";
// Every area is enabled so that each guide topic can be checked.
process.env.OPERIX_BROWSER_MODULE_ALLOWLIST =
  "core,crm,sales,projects,finance,documents,inventory,procurement,reports,attendance,payroll";
process.env.OPERIX_PAYMENT_EVIDENCE_KEY = randomBytes(32).toString("base64");
process.env.OPERIX_BROWSER_PRODUCTION_CSP = "1";
export default defineConfig({
  testDir: "e2e",
  testMatch: "help.spec.mjs",
  globalSetup: "./e2e/global-setup.mjs",
  workers: 1,
  timeout: 240000,
  reporter: "list",
  use: {
    ...devices["Desktop Chrome"],
    trace: "off",
    ...(process.env.CI ? {} : { channel: "msedge" }),
  },
});
