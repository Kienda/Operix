import { test, expect } from "@playwright/test";
import { randomUUID, randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { readFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";
import { state } from "./support.mjs";
const env = state(),
  requireApi = createRequire(resolve("backend/apps/api/package.json"));
const { PrismaClient } = requireApi("@operix/database"),
  argon2 = requireApi("argon2");
const { getSystemRole } = requireApi("@operix/permissions");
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
const db = new PrismaClient({ datasourceUrl: url.toString() });
let credentials;
test.beforeAll(async () => {
  const id = randomUUID(),
    password = randomBytes(24).toString("hex");
  const org = await db.organization.create({
    data: {
      name: "SYNTHETIC Commerce",
      slug: `commerce-${id}`,
      status: "ACTIVE",
    },
  });
  const definition = getSystemRole("company_owner");
  const role = await db.role.create({
    data: {
      organizationId: org.id,
      name: "Synthetic Owner",
      systemKey: "company_owner",
      permissions: definition.permissions,
      dataScope: "all",
    },
  });
  const user = await db.user.create({
    data: {
      email: `commerce.${id}@browser.test`,
      firstName: "Synthetic",
      lastName: "Owner",
      passwordHash: await argon2.hash(password),
    },
  });
  await db.organizationUser.create({
    data: {
      organizationId: org.id,
      userId: user.id,
      roleId: role.id,
      isOwner: true,
    },
  });
  for (const module of await db.module.findMany({
    where: { key: { in: ["core", "crm", "sales", "finance", "documents"] } },
  }))
    await db.organizationModule.create({
      data: { organizationId: org.id, moduleId: module.id },
    });
  await db.businessRecord.create({
    data: {
      organizationId: org.id,
      module: "customers",
      type: "customer",
      name: "SYNTHETIC Client",
      status: "ACTIVE",
      createdBy: user.id,
      updatedBy: user.id,
      data: { kind: "company" },
    },
  });
  credentials = { email: user.email, password, organizationId: org.id };
});
test.afterAll(() => db.$disconnect());

for (const language of ["en", "fr"])
  test(`itemized invoice, partial payment and receipt in ${language}`, async ({
    page,
    browser,
  }) => {
    await db.organization.update({
      where: { id: credentials.organizationId },
      data: {
        settings: { business: { language, format: "A4", industry: "retail" } },
      },
    });
    const errors = [];
    page.on("pageerror", (error) => {
      errors.push(error.message);
      console.log("Browser error:", error.message);
    });
    page.on("response", (response) => {
      if (response.status() >= 400)
        console.log(
          "HTTP failure:",
          response.status(),
          new URL(response.url()).pathname,
        );
    });
    await page.goto(`${env.web}/#/login`);
    await page.evaluate(
      (lang) => localStorage.setItem("operix.locale", lang),
      language,
    );
    await page.reload();
    await page
      .getByLabel(language === "fr" ? "E-mail professionnel" : "Work email", {
        exact: true,
      })
      .fill(credentials.email);
    await page
      .getByLabel(language === "fr" ? "Mot de passe" : "Password", {
        exact: true,
      })
      .fill(credentials.password);
    await page
      .getByRole("button", {
        name: language === "fr" ? "Se connecter" : "Sign in",
        exact: true,
      })
      .click();
    await page
      .getByRole("link", {
        name: language === "fr" ? "Factures et paiements" : "Invoices & payments",
      })
      .click();
    const create = language === "fr" ? "Émettre la facture" : "Issue invoice";
    await page
      .getByRole("button", {
        name: language === "fr" ? "Nouvelle facture" : "New invoice",
        exact: true,
      })
      .click();
    await expect(
      page.getByRole("combobox", {
        name: language === "fr" ? "Client" : "Customer",
        exact: true,
      }),
    ).toBeVisible({ timeout: 5000 });
    await page
      .getByRole("combobox", {
        name: language === "fr" ? "Client" : "Customer",
        exact: true,
      })
      .selectOption({ label: "SYNTHETIC Client" });
    await page
      .getByLabel(language === "fr" ? "Désignation" : "Description", {
        exact: true,
      })
      .fill("SYNTHETIC Cement");
    await page
      .getByLabel(
        language === "fr" ? "Quantité / poids" : "Quantity / weight",
        { exact: true },
      )
      .fill("2.5");
    await page
      .getByRole("textbox", {
        name: language === "fr" ? "Prix unitaire" : "Unit price",
        exact: true,
      })
      .fill("100");
    await page
      .getByRole("button", { name: create, exact: true })
      .last()
      .click();
    await expect(page.locator(".cx-document")).toContainText("250 GNF");
    mkdirSync("e2e/evidence/commercial", { recursive: true });
    await page.screenshot({
      path: `e2e/evidence/commercial/${language}-invoice-desktop.png`,
      fullPage: true,
      animations: "disabled",
    });
    await page.pdf({
      path: `e2e/evidence/commercial/${language}-invoice.pdf`,
      format: "A4",
      printBackground: true,
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({
      path: `e2e/evidence/commercial/${language}-invoice-mobile.png`,
      fullPage: true,
      animations: "disabled",
    });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page
      .getByRole("button", {
        name: language === "fr" ? "Fermer" : "Close",
        exact: true,
      })
      .click();
    await page
      .getByRole("button", {
        name: language === "fr" ? "Enregistrer un paiement" : "Record payment",
        exact: true,
      })
      .first()
      .click();
    await page
      .getByRole("textbox", {
        name: language === "fr" ? "Montant" : "Amount",
        exact: true,
      })
      .fill("100");
    await page
      .getByRole("button", {
        name: language === "fr" ? "Enregistrer un paiement" : "Record payment",
        exact: true,
      })
      .last()
      .click();
    await page
      .getByRole("button", {
        name:
          language === "fr"
            ? "Confirmer la réception du paiement"
            : "Confirm payment received",
      })
      .click();
    await page
      .getByRole("button", {
        name: language === "fr" ? "Reçu" : "Receipt",
        exact: true,
      })
      .click();
    await expect(page.locator(".cx-document")).toContainText("100 GNF");
    await page.screenshot({
      path: `e2e/evidence/commercial/${language}-receipt-desktop.png`,
      fullPage: true,
      animations: "disabled",
    });
    await page.pdf({
      path: `e2e/evidence/commercial/${language}-receipt.pdf`,
      format: "A4",
      printBackground: true,
    });
    await page
      .getByLabel(language === "fr" ? "Accès au partage" : "Share access", {
        exact: true,
      })
      .selectOption("LINK");
    await page
      .getByRole("button", {
        name:
          language === "fr" ? "Créer un lien de partage" : "Create share link",
        exact: true,
      })
      .click();
    const link = await page
      .getByLabel(language === "fr" ? "Lien du document" : "Document link", {
        exact: true,
      })
      .inputValue();
    const externalContext = await browser.newContext(),
      external = await externalContext.newPage();
    await external.goto(`${env.web}/${new URL(link).hash}`);
    await expect(external.locator(".cx-document")).toContainText("100 GNF");
    await expect(external.locator(".cx-document")).toContainText(
      "SYNTHETIC Client",
    );
    await page
      .getByRole("button", {
        name: language === "fr" ? "Révoquer" : "Revoke",
        exact: true,
      })
      .click();
    await external.reload();
    await expect(external.locator(".cx-document")).toHaveCount(0);
    await expect(external.getByRole("alert")).toBeVisible();
    await externalContext.close();
    await page
      .getByRole("button", {
        name:
          language === "fr" ? "Relevé de compte client" : "Customer statement",
        exact: true,
      })
      .click();
    await page
      .getByRole("combobox", {
        name: language === "fr" ? "Client" : "Customer",
        exact: true,
      })
      .selectOption({ label: "SYNTHETIC Client" });
    await page
      .getByRole("button", {
        name:
          language === "fr" ? "Relevé de compte client" : "Customer statement",
        exact: true,
      })
      .last()
      .click();
    await expect(page.locator(".cx-document")).toContainText(
      language === "fr"
        ? "Paiements vérifiés reçus"
        : "Verified payments received",
    );
    await expect(page.locator(".cx-document tbody tr").first()).toContainText(
      "100 GNF",
    );
    expect(errors).toEqual([]);
  });
