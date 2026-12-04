import { defineConfig, devices } from "@playwright/test";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { releaseMetadata } from "./scripts/release-metadata.mjs";
// Explicitly synthetic release identities in a disposable local database only.
const metadata = {
  ...releaseMetadata(),
  commitSha: "a".repeat(40),
  releaseId: "a".repeat(40) + "-1-1",
  environment: "test",
  buildTime: "2026-12-03T00:00:00Z",
};
process.env.OPERIX_RELEASE_METADATA = JSON.stringify(metadata);
process.env.OPERIX_BROWSER_MODULE_ALLOWLIST =
  "core,crm,sales,projects,finance,documents,inventory,platform";
process.env.OPERIX_RELEASE_JOURNAL = resolve("e2e/.system-journal.json");
const events = Array.from({ length: 23 }, (_, i) => ({
  metadata,
  eventId: `synthetic-${i}`,
  phase: "deployment",
  result: "succeeded",
  verification: "passed",
  rollback: "none",
  initiator: "synthetic-runner",
  at: new Date(Date.now() - i * 60000).toISOString(),
}));
events.unshift({
  metadata: {
    ...metadata,
    commitSha: "b".repeat(40),
    releaseId: "b".repeat(40) + "-2-1",
  },
  eventId: "synthetic-published",
  phase: "published",
  result: "succeeded",
  verification: "passed",
  rollback: "none",
  initiator: "synthetic-ci",
  at: new Date(Date.now() + 1000).toISOString(),
});
writeFileSync(
  process.env.OPERIX_RELEASE_JOURNAL,
  JSON.stringify({ syncedAt: new Date().toISOString(), events }),
);
export default defineConfig({
  testDir: "e2e",
  testMatch: "system.spec.mjs",
  globalSetup: "./e2e/global-setup.mjs",
  workers: 1,
  timeout: 60000,
  reporter: "list",
  use: {
    ...devices["Desktop Chrome"],
    ...(process.env.CI ? {} : { channel: "msedge" }),
  },
});
