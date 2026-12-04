import { test, expect } from "@playwright/test";
import { createRequire } from "node:module";
import { readFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";
import { state } from "./support.mjs";
const env = state(),
  requireApi = createRequire(resolve("backend/apps/api/package.json"));
const { PrismaClient } = requireApi("@operix/database"),
  argon2 = requireApi("argon2"),
  { getSystemRole } = requireApi("@operix/permissions");
const url = new URL(
  process.env.TEST_DATABASE_URL ??
    parseEnv(readFileSync("backend/.env", "utf8")).DATABASE_URL,
);
if (
  !["localhost", "127.0.0.1"].includes(url.hostname) ||
  !/^browser_test_[a-f0-9]{32}$/.test(env.schema)
)
  throw Error("Disposable local schema required");
url.searchParams.set("schema", env.schema);
const db = new PrismaClient({ datasourceUrl: url.toString() }),
  people = {};
test.beforeAll(async () => {
  const fixtureRun = `${env.run}-${test.info().workerIndex}`;
  const org = await db.organization.create({
    data: {
      name: "SYNTHETIC System GHT",
      slug: `system-${fixtureRun}`,
      status: "ACTIVE",
    },
  });
  for (const [key, roleKey] of [
    ["admin", "platform_super_admin"],
    ["owner", "company_owner"],
  ]) {
    const definition = getSystemRole(roleKey),
      password = `Synthetic-${env.schema}-${key}`,
      email = `system.${key}.${fixtureRun}@synthetic.test`;
    const user = await db.user.create({
      data: {
        email,
        firstName: "Synthetic",
        lastName: key,
        passwordHash: await argon2.hash(password),
      },
    });
    if (key === "admin")
      await db.platformBillingSettings.upsert({
        where: { id: "ght" },
        update: { organizationId: org.id, updatedBy: user.id },
        create: {
          id: "ght",
          organizationId: org.id,
          issuer: { company: "SYNTHETIC" },
          instructions: {},
          updatedBy: user.id,
        },
      });
    const role = await db.role.create({
      data: {
        organizationId: org.id,
        name: definition.name,
        systemKey: definition.key,
        permissions: definition.permissions,
        dataScope: definition.dataScope,
      },
    });
    await db.organizationUser.create({
      data: {
        organizationId: org.id,
        userId: user.id,
        roleId: role.id,
        status: "ACTIVE",
      },
    });
    people[key] = { email, password };
  }
  mkdirSync("e2e/evidence/system", { recursive: true });
});
test.afterAll(() => db.$disconnect());
async function login(page, key, lang) {
  await page.addInitScript(
    (lang) => localStorage.setItem("operix.locale", lang),
    lang,
  );
  await page.goto(`${env.web}/login`);
  await page
    .getByLabel(lang === "fr" ? "E-mail professionnel" : "Work email", {
      exact: true,
    })
    .fill(people[key].email);
  await page
    .getByLabel(lang === "fr" ? "Mot de passe" : "Password", { exact: true })
    .fill(people[key].password);
  await page
    .getByRole("button", {
      name: lang === "fr" ? "Se connecter" : "Sign in",
      exact: true,
    })
    .click();
  await expect(page.locator(".px-version")).toBeVisible();
}
for (const lang of ["en", "fr"])
  test(`trusted system diagnostics in ${lang}`, async ({ page }) => {
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await login(page, "admin", lang);
    const link = page.locator("a.px-version");
    await expect(link).toContainText("aaaaaaa");
    await page.screenshot({
      path: `e2e/evidence/system/${lang}-sidebar.png`,
      fullPage: true,
    });
    await link.click();
    await expect(
      page.getByRole("heading", {
        name: lang === "fr" ? "Informations système" : "System Information",
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      page.getByText(
        lang === "fr"
          ? "Une nouvelle version d’Operix a été publiée, mais n’a pas encore été déployée."
          : "A new Operix release has been published but has not yet been deployed.",
        { exact: true },
      ),
    ).toBeVisible();
    await expect(page.locator("tbody tr")).toHaveCount(20);
    await page
      .context()
      .grantPermissions(["clipboard-read", "clipboard-write"]);
    await page
      .getByRole("button", {
        name:
          lang === "fr"
            ? "Copier l’identifiant de version"
            : "Copy release identifier",
        exact: true,
      })
      .click();
    await expect(
      page.getByText(lang === "fr" ? "Copié" : "Copied", { exact: true }),
    ).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      "a".repeat(40) + "-1-1",
    );
    await page.screenshot({
      path: `e2e/evidence/system/${lang}-system.png`,
      fullPage: true,
    });
    await page
      .getByRole("button", {
        name: lang === "fr" ? "Suivant" : "Next",
        exact: true,
      })
      .click();
    await expect(page.locator("tbody tr")).toHaveCount(4);
    await page.screenshot({
      path: `e2e/evidence/system/${lang}-history.png`,
      fullPage: true,
    });
    await page
      .getByLabel(lang === "fr" ? "Résultat" : "Result", { exact: true })
      .selectOption("failed");
    await expect(page.locator("tbody tr")).toHaveCount(0);
    await expect(
      page.getByText(
        lang === "fr"
          ? "Aucun événement de déploiement fiable disponible."
          : "No trusted deployment events available.",
        { exact: true },
      ),
    ).toBeVisible();
    await page
      .getByLabel(lang === "fr" ? "Résultat" : "Result", { exact: true })
      .selectOption("");
    await expect(page.locator("tbody tr")).toHaveCount(20);
    await page.setViewportSize({ width: 768, height: 1024 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator(".px-sidebar")).not.toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: `e2e/evidence/system/${lang}-mobile.png`,
      fullPage: true,
    });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    expect(errors).toEqual([]);
  });
test("ordinary company users see only the version and cannot open diagnostics", async ({
  page,
}) => {
  await login(page, "owner", "en");
  const scripts = await page.evaluate(() =>
    performance
      .getEntriesByType("resource")
      .map((resource) => resource.name)
      .filter((name) => new URL(name).pathname.endsWith(".js")),
  );
  expect(scripts.length).toBeGreaterThan(0);
  for (const url of scripts) {
    const source = await (await page.request.get(url)).text();
    expect(source).not.toContain("a".repeat(40));
    expect(source).not.toContain("2026-12-03T00:00:00Z");
  }
  await expect(page.locator(".px-version")).toHaveText(
    /^Operix v\d+\.\d+\.\d+$/,
  );
  await expect(page.locator("a.px-version")).toHaveCount(0);
  await page.goto(`${env.web}/admin/system`);
  await expect(
    page.getByRole("heading", { name: "System Information" }),
  ).toHaveCount(0);
});
