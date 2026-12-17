import { defineConfig, devices } from "@playwright/test";
// Attendance is outside the live module ceiling; it is enabled here to test the page.
process.env.OPERIX_BROWSER_MODULE_ALLOWLIST =
  "core,crm,sales,projects,attendance";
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
