import { defineConfig, devices } from "@playwright/test";
// Attendance and payroll are outside the live module ceiling; they are enabled here to test the pages.
process.env.OPERIX_BROWSER_MODULE_ALLOWLIST =
  "core,crm,sales,projects,attendance,payroll";
export default defineConfig({
  testDir: "e2e",
  testMatch: "self-service.spec.mjs",
  globalSetup: "./e2e/global-setup.mjs",
  workers: 1,
  timeout: 90000,
  reporter: "list",
  use: {
    ...devices["Desktop Chrome"],
    trace: "off",
    ...(process.env.CI ? {} : { channel: "msedge" }),
  },
});
