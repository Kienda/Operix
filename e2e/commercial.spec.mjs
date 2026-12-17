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
        name: language === "fr" ? "Documents et ventes" : "Documents & sales",
      })
      .click();
    const create = language === "fr" ? "Émettre la facture" : "Issue invoice";
    await page.getByRole("button", { name: create, exact: true }).click();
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

test("a company designs its own documents and new ones use that design", async ({
  page,
}) => {
  await db.organization.update({
    where: { id: credentials.organizationId },
    data: { settings: {} },
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`${env.web}/#/login`);
  await page.evaluate(() => localStorage.setItem("operix.locale", "fr"));
  await page.reload();
  await page
    .getByLabel("E-mail professionnel", { exact: true })
    .fill(credentials.email);
  await page
    .getByLabel("Mot de passe", { exact: true })
    .fill(credentials.password);
  await page.getByRole("button", { name: "Se connecter", exact: true }).click();
  await page.getByRole("link", { name: "Documents et ventes" }).click();
  await page
    .getByRole("button", { name: "Paramètres entreprise", exact: true })
    .click();

  const preview = page.locator(".dd-preview .cx-document");
  await expect(preview).toHaveClass(/dx-carnet/);
  await expect(preview).toContainText(
    "Quatre millions deux cent quarante mille francs guinéens",
  );
  await page.getByRole("radio", { name: /Cadre/ }).check();
  await expect(preview).toHaveClass(/dx-cadre/);
  // Pictures far above the stored limit, as they come from a phone.
  const picture = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1800;
    canvas.height = 1300;
    const context = canvas.getContext("2d");
    const noise = context.createImageData(canvas.width, canvas.height);
    for (let i = 0; i < noise.data.length; i++)
      noise.data[i] = i % 4 === 3 ? 255 : (i * 7919) % 251;
    context.putImageData(noise, 0, 0);
    context.fillStyle = "#0b4ea2";
    for (let i = 0; i < 400; i++)
      context.fillRect(Math.random() * 1800, Math.random() * 1300, 60, 60);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  const file = {
    name: "chantier.png",
    mimeType: "image/png",
    buffer: Buffer.from(picture, "base64"),
  };
  expect(file.buffer.length).toBeGreaterThan(150000);
  await page.getByLabel("Logo", { exact: false }).first().setInputFiles(file);
  await expect(preview.locator(".cx-logo")).toBeVisible();
  for (const n of [1, 2, 3]) {
    await page.getByLabel(/Photos de vos réalisations/).setInputFiles(file);
    await expect(preview.locator(".dx-photos img")).toHaveCount(n);
  }
  await page.getByLabel(/^Activité/).fill("Pose de pavés et dalettes");
  await page.getByLabel(/^Nom dans une autre langue/).fill("مؤسسة تجريبية");
  await page.getByLabel(/^Signature à gauche/).fill("Le Responsable");
  await page.getByLabel("Ligne supplémentaire 1", { exact: true }).fill("Site");
  await page
    .getByLabel("Ligne supplémentaire 2", { exact: true })
    .fill("Surface");
  await page
    .getByRole("combobox", { name: "Format des reçus", exact: true })
    .selectOption("receipt");
  await page.screenshot({
    path: "e2e/evidence/commercial/fr-design-desktop.png",
    fullPage: true,
    animations: "disabled",
  });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(page.getByText(/^Enregistré\. Les nouveaux/)).toBeVisible();

  await page.getByRole("button", { name: "Factures", exact: true }).click();
  await page
    .getByRole("button", { name: "Émettre la facture", exact: true })
    .click();
  await page
    .getByRole("combobox", { name: "Client", exact: true })
    .selectOption({ label: "SYNTHETIC Client" });
  await page.getByLabel("Site", { exact: true }).fill("Lambanyi");
  await page.getByLabel("Désignation", { exact: true }).fill("Pavés");
  await page
    .getByRole("textbox", { name: "Prix unitaire", exact: true })
    .fill("1250000");
  await page
    .getByRole("button", { name: "Émettre la facture", exact: true })
    .last()
    .click();
  const issued = page.locator(".cx-document");
  await expect(issued).toHaveClass(/dx-cadre/);
  await expect(issued).toContainText("Site : Lambanyi");
  // Left empty on the form, so not printed.
  await expect(issued).not.toContainText("Surface");
  await expect(issued).toContainText("Le Responsable");
  await expect(issued).toContainText("مؤسسة تجريبية");
  await expect(issued).toContainText(
    "Un million deux cent cinquante mille francs guinéens",
  );

  // A later change of design leaves an issued invoice as it was.
  const stored = await db.organization.findUniqueOrThrow({
    where: { id: credentials.organizationId },
  });
  stored.settings.business.branding.design.style = "sobre";
  await db.organization.update({
    where: { id: credentials.organizationId },
    data: { settings: stored.settings },
  });
  await page.getByRole("button", { name: "Fermer", exact: true }).click();
  await page
    .getByRole("button", { name: "Aperçu", exact: true })
    .first()
    .click();
  await expect(issued).toHaveClass(/dx-cadre/);
  expect(errors).toEqual([]);
});
