// Run only after a separately approved deployment, with an authorized staging
// GHT health account. No cloud credentials, tracing, or session files are emitted.
import { chromium, expect } from "@playwright/test";
import { readFileSync, mkdirSync } from "node:fs";
const expected = JSON.parse(
  readFileSync(
    process.env.OPERIX_APPROVED_METADATA_FILE ?? "deploy/build-metadata.json",
    "utf8",
  ),
);
const origin = new URL(
  process.env.OPERIX_LIVE_URL ?? "https://operix.globalhightech.com",
);
if (
  origin.protocol !== "https:" ||
  origin.username ||
  origin.password ||
  origin.pathname !== "/" ||
  origin.search ||
  origin.hash
)
  throw Error("Approved HTTPS origin required");
if (!process.env.OPERIX_LIVE_USER || !process.env.OPERIX_LIVE_PASSWORD)
  throw Error("Authorized live verification account is not configured");
const browser = await chromium.launch({
  headless: true,
  env: Object.fromEntries(
    Object.entries(process.env).filter(
      ([key, value]) => !key.startsWith("AWS_") && typeof value === "string",
    ),
  ),
});
const context = await browser.newContext({ locale: "en-US" }),
  page = await context.newPage();
try {
  await page.addInitScript(() => localStorage.setItem("operix.locale", "en"));
  await page.goto(new URL("/login", origin).href);
  await page
    .getByLabel("Work email", { exact: true })
    .fill(process.env.OPERIX_LIVE_USER);
  await page
    .getByLabel("Password", { exact: true })
    .fill(process.env.OPERIX_LIVE_PASSWORD);
  const response = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/v1/auth/login") && r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  const login = await response;
  if (!login.ok()) throw Error("Authorized live login failed");
  await expect(page.locator("a.px-version")).toBeVisible({ timeout: 15000 });
  const status = page.waitForResponse((r) =>
    r.url().includes("/api/v1/admin/system/status?"),
  );
  await page.locator("a.px-version").click();
  const observed = await (await status).json();
  for (const key of [
    "version",
    "commitSha",
    "releaseId",
    "buildTime",
    "environment",
    "frontendVersion",
    "backendVersion",
  ]) {
    if (observed.backend[key] !== expected[key])
      throw Error(`Approved backend identity mismatch: ${key}`);
  }
  if (
    observed.frontend.commitSha !== expected.commitSha ||
    observed.frontend.releaseId !== expected.releaseId ||
    observed.frontend.version !== expected.version
  )
    throw Error("Live frontend identity mismatch");
  if (!observed.backend.deployedAt || observed.deploymentStatus !== "succeeded")
    throw Error("Successful deployment receipt is missing");
  mkdirSync("e2e/evidence/live-system", { recursive: true });
  await expect(
    page.getByRole("heading", { name: "System Information", exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: "e2e/evidence/live-system/system.png",
    fullPage: true,
  });
  console.log(
    JSON.stringify({
      verification: "passed",
      version: expected.version,
      commitSha: expected.commitSha,
      releaseId: expected.releaseId,
      deployedAt: observed.backend.deployedAt,
    }),
  );
} finally {
  // Normal logout revokes this verification session; secrets never reach logs.
  const logout = page.getByRole("button", { name: "Sign out", exact: true });
  if (await logout.isVisible().catch(() => false))
    await logout.click().catch(() => {});
  await context.close();
  await browser.close();
}
