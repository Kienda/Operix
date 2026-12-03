import { defineConfig, devices } from "@playwright/test";
process.env.OPERIX_BROWSER_MODULE_ALLOWLIST =
  "core,crm,sales,projects,finance,documents";
export default defineConfig({
  testDir: "e2e",
  testMatch: "commercial.spec.mjs",
  globalSetup: "./e2e/global-setup.mjs",
  workers: 1,
  timeout: 60000,
  reporter: "list",
  use: {
    ...devices["Desktop Chrome"],
    actionTimeout: 15000,
    screenshot: "only-on-failure",
    ...(process.env.CI ? {} : { channel: "msedge" }),
  },
});
