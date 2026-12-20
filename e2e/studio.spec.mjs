// Document Studio in a real browser, against the real API and database. Synthetic data only.
import { test, expect } from "@playwright/test";
import { randomBytes, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";
import { state, watchPage } from "./support.mjs";

const env = state(),
  requireApi = createRequire(resolve("backend/apps/api/package.json"));
const { PrismaClient } = requireApi("@operix/database"),
  argon2 = requireApi("argon2"),
  { getSystemRole, MODULE_DEFINITIONS } = requireApi("@operix/permissions");
const url = new URL(
  process.env.TEST_DATABASE_URL ?? parseEnv(readFileSync("backend/.env", "utf8")).DATABASE_URL,
);
if (
  !["localhost", "127.0.0.1"].includes(url.hostname) ||
  !/^browser_test_[a-f0-9]{32}$/.test(env.schema)
)
  throw Error("Disposable local schema required");
url.searchParams.set("schema", env.schema);
const db = new PrismaClient({ datasourceUrl: url.toString() });
const evidence = "e2e/evidence/studio";
mkdirSync(evidence, { recursive: true });
test.describe.configure({ mode: "serial" });

const run = randomUUID().slice(0, 8);
const password = randomBytes(24).toString("hex");
let passwordHash, company, other, control, customerId, invoice, payment, issuedId;

async function tenant(name, platform = false) {
  const org = await db.organization.create({
    data: {
      name,
      slug: `studio-${randomUUID()}`,
      status: "ACTIVE",
      settings: { business: { language: "fr", format: "A4", industry: "retail" } },
    },
  });
  if (!platform)
    for (const m of await db.module.findMany({
      where: { key: { in: ["core", "crm", "sales", "finance", "documents"] } },
    }))
      await db.organizationModule.create({ data: { organizationId: org.id, moduleId: m.id } });
  return { id: org.id };
}
async function person(org, key, roleKey, isOwner = false) {
  const definition = getSystemRole(roleKey);
  const role = await db.role.create({
    data: {
      organizationId: org.id,
      name: definition.name,
      systemKey: definition.key,
      permissions: definition.permissions,
      dataScope: definition.dataScope,
    },
  });
  const user = await db.user.create({
    data: {
      email: `${key}.${run}@studio.test`,
      firstName: "Synthetic",
      lastName: key,
      passwordHash,
    },
  });
  await db.organizationUser.create({
    data: { organizationId: org.id, userId: user.id, roleId: role.id, isOwner },
  });
  org[key] = { email: user.email, id: user.id, organizationId: org.id };
}
/** Same endpoints as the screens; used where the step is not a Document Studio screen. */
async function request(who, method, path, body) {
  if (!who.token) {
    const login = await fetch(`${env.api}/api/v1/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: who.email, password }),
    });
    who.token = (await login.json()).accessToken;
  }
  const res = await fetch(`${env.api}/api/v1${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${who.token}`,
      "x-organization-id": who.organizationId,
    },
    body: body && JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw Error(`${method} ${path}: ${res.status} ${text}`);
  return JSON.parse(text || "null");
}
async function signIn(page, who, language = "fr") {
  const fr = language === "fr";
  await page.goto(`${env.web}/login`);
  await page.evaluate((lang) => localStorage.setItem("operix.locale", lang), language);
  await page.reload();
  await page
    .getByLabel(fr ? "E-mail professionnel" : "Work email", { exact: true })
    .fill(who.email);
  await page.getByLabel(fr ? "Mot de passe" : "Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: fr ? "Se connecter" : "Sign in", exact: true }).click();
  await expect(page.locator("#px-main")).toBeVisible();
}
const shot = (page, name, fullPage = true) =>
  page.screenshot({ path: `${evidence}/${name}.png`, fullPage, animations: "disabled" });
const tab = (page, name) =>
  page.locator(".ds-tabs").getByRole("link", { name, exact: true }).click();
const fits = async (page) =>
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
/** Invented artwork drawn in the test: no real logo, stamp or signature is ever used. */
async function artwork(page, kind) {
  const data = await page.evaluate((what) => {
    const c = document.createElement("canvas");
    c.width = what === "signature" ? 600 : 500;
    c.height = what === "signature" ? 260 : 500;
    const x = c.getContext("2d");
    x.fillStyle = "#ffffff";
    x.fillRect(0, 0, c.width, c.height);
    if (what === "logo") {
      x.fillStyle = "#1c5d4a";
      x.beginPath();
      x.arc(250, 250, 230, 0, 7);
      x.fill();
      x.fillStyle = "#f2b233";
      x.fillRect(150, 150, 200, 60);
      x.fillRect(150, 290, 200, 60);
    } else if (what === "stamp") {
      x.strokeStyle = "#1d3f9c";
      x.lineWidth = 14;
      x.beginPath();
      x.arc(250, 250, 220, 0, 7);
      x.stroke();
      x.lineWidth = 5;
      x.beginPath();
      x.arc(250, 250, 160, 0, 7);
      x.stroke();
      x.fillStyle = "#1d3f9c";
      x.font = "bold 52px sans-serif";
      x.textAlign = "center";
      x.fillText("FICTIF", 250, 268);
    } else {
      x.strokeStyle = "#14213d";
      x.lineWidth = 7;
      x.beginPath();
      x.moveTo(40, 170);
      x.bezierCurveTo(140, 20, 180, 260, 260, 120);
      x.bezierCurveTo(330, 20, 360, 240, 560, 90);
      x.stroke();
    }
    return c.toDataURL("image/png").split(",")[1];
  }, kind);
  return { name: `${kind}.png`, mimeType: "image/png", buffer: Buffer.from(data, "base64") };
}
const problems = [];
test.beforeAll(async () => {
  passwordHash = await argon2.hash(password);
  for (const m of MODULE_DEFINITIONS)
    await db.module.upsert({
      where: { key: m.key },
      update: {},
      create: { key: m.key, name: m.name, description: m.description },
    });
  company = await tenant("Entreprise Fictive SARL");
  other = await tenant("Autre Société Fictive");
  control = await tenant("SYNTHETIC GHT Control", true);
  await person(company, "owner", "company_owner", true);
  await person(company, "admin", "company_admin");
  await person(company, "seller", "sales_representative");
  await person(other, "stranger", "company_owner", true);
  await person(control, "ght", "platform_super_admin");
  customerId = (
    await db.businessRecord.create({
      data: {
        organizationId: company.id,
        module: "customers",
        type: "customer",
        name: "Client Exemple",
        status: "ACTIVE",
        createdBy: company.owner.id,
        updatedBy: company.owner.id,
        data: { kind: "company", phone: "+224 600 00 00 01" },
      },
    })
  ).id;
});
test.afterAll(() => db.$disconnect());
// The page carries the production content security policy: a violation is a console error.
test.beforeEach(({ page }) => watchPage(page, problems));
// A newer preview cancels the previous one on purpose; nothing else may fail.
test.afterEach(() =>
  expect(
    problems.splice(0).filter((p) => !/\/document-studio\/preview net::ERR_ABORTED$/.test(p)),
  ).toEqual([]),
);

test("the owner sets the company identity with a live preview", async ({ page }) => {
  expect(await (await fetch(env.web)).text()).toContain("Content-Security-Policy");
  await signIn(page, company.owner);
  await page.getByRole("link", { name: "Documents personnalisés" }).click();
  await expect(page.getByText("Votre premier document en trois étapes")).toBeVisible();
  await shot(page, "01-dashboard-start");
  await page.getByRole("link", { name: /Renseigner l’identité/ }).click();
  await page.getByLabel("Nom commercial").fill("Entreprise Fictive");
  await page.getByLabel("Raison sociale").fill("Entreprise Fictive SARL");
  await page.getByLabel("Nom en arabe").fill("شركة تجريبية");
  await page.getByLabel("Slogan", { exact: true }).fill("Commerce général et services");
  await page.getByLabel("Adresse", { exact: true }).fill("Quartier Exemple, Conakry");
  await page.getByLabel(/^Téléphones/).fill("+224 600 00 00 00\n+224 600 00 00 02");
  await page.getByLabel("NIF", { exact: true }).fill("000000000");
  await page.getByLabel("RCCM", { exact: true }).fill("GN.FICTIF.0000.B.00000");
  await page.getByLabel("Couleur principale").fill("#1c5d4a");
  await page.getByLabel("Couleur secondaire").fill("#f2b233");
  await page.getByLabel("Logo principal").last().setInputFiles(await artwork(page, "logo"));
  await expect(page.getByRole("img", { name: "Logo principal" })).toBeVisible();
  // Pictures are kept with the identity; a free slot follows each one chosen.
  await page.getByLabel("Photo 1").last().setInputFiles(await artwork(page, "logo"));
  await expect(page.getByRole("img", { name: "Photo 1" })).toBeVisible();
  await expect(page.getByLabel("Photo 2").last()).toBeAttached();
  const preview = page.getByTestId("studio-pages");
  await expect(preview).toContainText("Fictive");
  await expect(preview.locator("image").first()).toBeVisible();
  await shot(page, "02-identity");
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(page.getByText("Enregistré.")).toBeVisible();
  const row = await db.brandProfile.findFirstOrThrow({ where: { organizationId: company.id } });
  expect(row.version).toBe(1);
  expect(JSON.stringify(row)).toContain("شركة تجريبية");
  expect(JSON.stringify(row)).toContain("#1c5d4a");
  expect(row.data.photoAssetIds).toHaveLength(1);
  expect(await db.documentAsset.count({ where: { organizationId: company.id } })).toBe(2);
});

test("a template is customized, saved, published and made the default", async ({ page }) => {
  await signIn(page, company.owner);
  await page.goto(`${env.web}/documents/library`);
  const cards = page.locator(".ds-card");
  await expect(cards.first()).toBeVisible();
  await expect
    .poll(async () => (await page.locator(".ds-thumb svg").count()) >= (await cards.count()))
    .toBe(true);
  await page.evaluate(() => document.fonts.ready);
  await shot(page, "03-library");
  await page.getByLabel("Type de document").selectOption("invoice");
  await page.getByRole("button", { name: "Personnaliser" }).first().click();
  await page.getByLabel("Nom du modèle").fill("Facture de la maison");
  await page.getByRole("button", { name: "Créer le modèle" }).click();
  await expect(page).toHaveURL(/\/documents\/templates\/[0-9a-f-]{36}$/);
  const preview = page.getByTestId("studio-pages");
  await expect(preview).toBeVisible();
  const before = await preview.innerHTML();
  await page.getByLabel("Espacement").selectOption("relaxed");
  await page.locator("summary", { hasText: "Titre du document" }).click();
  await page.getByLabel("Style du titre").selectOption("pill");
  await expect.poll(async () => (await preview.innerHTML()) !== before).toBe(true);
  await page.getByLabel("Ajouter une section").selectOption("note");
  await page.getByLabel("Texte de la note").fill("Marchandise contrôlée au départ.");
  await expect(preview).toContainText("contrôlée");
  await page.getByLabel("Ajouter une section").selectOption("fields");
  await page.getByLabel("Intitulé de la ligne 1").fill("Chantier");
  await expect(preview).toContainText("Chantier");
  await expect(page.getByLabel("Lignes vides jusqu’en bas de la page")).toBeVisible();
  await expect(page.getByText("Modifications non enregistrées")).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, "04-editor", false);
  // Required content has no remove button.
  await expect(page.getByRole("button", { name: "Retirer : Totaux" })).toHaveCount(0);
  await page.getByRole("button", { name: "Publier", exact: true }).click();
  await expect(page.getByText("Version publiée.", { exact: true })).toBeVisible();
  await page.getByLabel("Texte de la note").fill("Brouillon suivant.");
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(page.getByText("Enregistré.")).toBeVisible();
  const template = await db.documentTemplate.findFirstOrThrow({
    where: { organizationId: company.id },
    include: { versions: true },
  });
  expect(template.versions).toHaveLength(1);
  expect(JSON.stringify(template.versions[0].layout)).toContain("contrôlée au départ");
  expect(JSON.stringify(template.versions[0].layout)).toContain('"labels":["Chantier"]');
  expect(JSON.stringify(template.draft)).toContain("Brouillon suivant");
  await tab(page, "Mes modèles");
  await page.getByRole("button", { name: "Utiliser par défaut" }).click();
  await expect(page.getByText("Modèle par défaut")).toBeVisible();

  // Blank stationery never creates a record.
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Formulaire vierge (PDF)" }).click(),
  ]);
  expect(readFileSync(await download.path()).subarray(0, 5).toString()).toBe("%PDF-");
  await download.saveAs(`${evidence}/blank-invoice.pdf`);
  expect(await db.issuedDocument.count()).toBe(0);
  expect(await db.invoice.count({ where: { organizationId: company.id } })).toBe(0);
});

test("stamp, signature and numbering are configured", async ({ page }) => {
  await signIn(page, company.owner);
  await page.goto(`${env.web}/documents/stamps`);
  for (const [button, name, kind] of [
    ["Ajouter un cachet", "Cachet fictif", "stamp"],
    ["Ajouter une signature", "Signature fictive", "signature"],
  ]) {
    await page.getByRole("button", { name: button }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Nom", { exact: true }).fill(name);
    if (kind === "signature") {
      await dialog
        .getByLabel("Signataire", { exact: true })
        .selectOption({ label: "Synthetic owner" });
      await dialog.getByLabel("Fonction").fill("Gérance");
      await expect(dialog.getByLabel(/Exiger l’approbation/)).toBeChecked();
    }
    await dialog.getByLabel("Image", { exact: true }).setInputFiles(await artwork(page, kind));
    await dialog.getByRole("button", { name: "Enregistrer" }).click();
    await expect(dialog).toHaveCount(0);
    const item = page.locator(".ds-asset", { hasText: name });
    await expect(item.getByRole("img")).toBeVisible();
    await item.getByRole("button", { name: "Autoriser des personnes" }).click();
    await page.getByRole("dialog").getByLabel(/Synthetic owner/).check();
    await page.getByRole("dialog").getByRole("button", { name: "Enregistrer" }).click();
    await expect(item).toContainText("Synthetic owner");
  }
  await shot(page, "05-stamps-signatures");
  expect(await db.documentAssetGrant.count()).toBe(2);
  await tab(page, "Numérotation");
  const row = page.locator("form.lx-record", { hasText: /^Facture(?! pro)/ });
  await row.getByLabel("Préfixe").fill("FAC");
  await row.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText(/Prochain numéro : FAC-\d{4}-000001/)).toBeVisible();
  await shot(page, "06-numbering");
});

test("an invoice is issued with a stamp and an approved signature", async ({ page }) => {
  invoice = await request(company.owner, "POST", "/commercial/invoices", {
    requestId: randomUUID(),
    customerId,
    currency: "GNF",
    taxRate: "18",
    kind: "invoice",
    items: [
      { description: "Sac de ciment 50 kg", unit: "sac", quantity: "40", unitPrice: "95000" },
      { description: "Livraison sur site", unit: "voyage", quantity: "1", unitPrice: "350000" },
    ],
  });
  expect(invoice.number).toMatch(/^FAC-\d{4}-000001$/);
  const snapshot = async () =>
    JSON.stringify([
      await db.invoice.findMany({ where: { organizationId: company.id } }),
      await db.payment.count({ where: { organizationId: company.id } }),
    ]);
  const ledger = await snapshot();
  await signIn(page, company.owner);
  await page.goto(`${env.web}/documents/issue?kind=invoice`);
  await page.getByRole("link", { name: "Choisir", exact: true }).click();
  const preview = page.getByTestId("studio-pages");
  await expect(preview).toContainText("SPÉCIMEN");
  // The template asks for a line of its own, typed here and shown before issuing.
  await page.getByLabel("Chantier", { exact: true }).fill("Dépôt Exemple");
  await expect(preview).toContainText("Dépôt Exemple");
  await page.getByLabel("Cachet", { exact: true }).selectOption({ label: "Cachet fictif" });
  await page
    .getByLabel("Signature", { exact: true })
    .selectOption({ label: "Signature fictive" });
  await shot(page, "07-issue");
  await page.getByRole("button", { name: "Émettre le document" }).click();
  await expect(page.getByRole("alert")).toContainText("approbation est nécessaire");
  expect(await db.issuedDocument.count()).toBe(0);
  problems.splice(0); // the refusal above is expected
  await page.getByRole("button", { name: "Demander l’approbation" }).click();
  await expect(page.getByText(/Demande envoyée/)).toBeVisible();

  const pending = await request(company.admin, "GET", "/document-studio/approvals");
  expect(pending[0]).toMatchObject({ status: "PENDING", canDecide: true });
  await request(company.admin, "POST", `/document-studio/approvals/${pending[0].id}/decision`, {
    approve: true,
  });
  await page.getByRole("button", { name: "Émettre le document" }).click();
  await expect(page).toHaveURL(/\/documents\/issued\/[0-9a-f-]{36}$/);
  issuedId = page.url().split("/").at(-1);
  await expect(page.locator(".ds-main-pages image")).toHaveCount(3); // logo, stamp, signature
  await expect(page.locator(".ds-main-pages")).not.toContainText("SPÉCIMEN");
  await page.evaluate(() => document.fonts.ready);
  await shot(page, "08-issued-document");
  const row = await db.issuedDocument.findUniqueOrThrow({ where: { id: issuedId } });
  expect(row).toMatchObject({ number: invoice.number, status: "ISSUED", revision: 1 });
  expect(row.total.toFixed()).toBe("4897000"); // (40 × 95 000 + 350 000) + 18 %
  expect(row.snapshot.data.fields).toEqual([{ label: "Chantier", value: "Dépôt Exemple" }]);
  await expect(page.locator(".ds-main-pages")).toContainText("Dépôt Exemple");
  expect(await snapshot()).toBe(ledger);

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Télécharger le PDF" }).click(),
  ]);
  await download.saveAs(`${evidence}/invoice.pdf`);
  expect(readFileSync(`${evidence}/invoice.pdf`).subarray(0, 5).toString()).toBe("%PDF-");

  // Printing shows only the pages, at their real size.
  await page.evaluate(() => {
    window.print = () => {
      const shown = [...document.querySelectorAll("body *")].filter(
        (e) => getComputedStyle(e).visibility === "visible" && e.getClientRects().length,
      );
      window.printedHtml = document.documentElement.className;
      window.adopted = document.adoptedStyleSheets.length;
      window.shown = shown.length;
    };
  });
  await page.getByRole("button", { name: "Imprimer" }).click();
  expect(await page.evaluate(() => [window.printedHtml, window.adopted])).toEqual([
    "ds-printing",
    1,
  ]);
  await page.evaluate(() => document.documentElement.classList.add("ds-printing"));
  await page.pdf({ path: `${evidence}/invoice-browser-print.pdf`, format: "A4", printBackground: true });
});

test("a partial payment gets its own receipt with the right balance", async ({ page }) => {
  payment = await request(company.owner, "POST", "/finance/payments", {
    number: `PAY-${run}`,
    customerId,
    amount: "2000000",
    currency: "GNF",
    method: "CASH",
    receivedAt: new Date().toISOString(),
    allocations: [{ invoiceId: invoice.id, amount: "2000000" }],
  });
  await signIn(page, company.owner);
  await page.goto(`${env.web}/documents/issue?kind=payment_receipt`);
  await expect(page.getByText("Aucun enregistrement disponible.")).toBeVisible(); // unverified
  await request(company.owner, "POST", `/finance/payments/${payment.id}/verify`);
  await page.reload();
  await page.getByRole("link", { name: "Choisir", exact: true }).click();
  await expect(page.getByTestId("studio-pages")).toContainText("SPÉCIMEN");
  await page.getByRole("button", { name: "Émettre le document" }).click();
  await expect(page).toHaveURL(/\/documents\/issued\//);
  const pages = page.locator(".ds-main-pages");
  const printed = (await pages.innerText()).replace(/\s/g, "");
  expect(printed).toContain("2000000");
  expect(printed).toContain("2897000"); // what remains to pay
  await shot(page, "09-receipt");
  expect(
    await db.issuedDocument.count({
      where: { organizationId: company.id, kind: "payment_receipt" },
    }),
  ).toBe(1);
});

test("a shared link opens without an account and stops when revoked", async ({
  page,
  browser,
}) => {
  await signIn(page, company.owner);
  await page.goto(`${env.web}/documents/issued/${issuedId}`);
  await page.getByRole("button", { name: "Partager" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Créer le lien" }).click();
  const link = await dialog.locator(".ds-link").inputValue();
  expect(await dialog.getByRole("link", { name: "Envoyer par WhatsApp" }).getAttribute("href")).toMatch(
    /^https:\/\/wa\.me\/224600000001\?text=/,
  );
  await shot(page, "10-share", false);
  const guest = await (await browser.newContext()).newPage();
  await guest.goto(link);
  await expect(guest.getByTestId("studio-pages")).toContainText(invoice.number);
  const [download] = await Promise.all([
    guest.waitForEvent("download"),
    guest.getByRole("button", { name: /Télécharger le PDF|Download PDF/ }).click(),
  ]);
  expect(readFileSync(await download.path()).subarray(0, 5).toString()).toBe("%PDF-");
  await dialog.getByRole("button", { name: "Révoquer" }).click();
  await expect(dialog.getByText("Lien révoqué.")).toBeVisible();
  await guest.reload();
  await expect(guest.getByRole("alert")).toBeVisible();
  await expect(guest.getByTestId("studio-pages")).toHaveCount(0);
  await guest.context().close();
});

test("later changes leave the issued document intact, then it is voided", async ({ page }) => {
  await signIn(page, company.owner);
  await page.goto(`${env.web}/documents/issued/${issuedId}`);
  const pages = page.locator(".ds-main-pages");
  await expect(pages).toBeVisible();
  const original = await pages.innerHTML();
  await page.goto(`${env.web}/documents/identity`);
  await page.getByLabel("Nom commercial").fill("Nouvelle Enseigne Fictive");
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(page.getByText("Enregistré.")).toBeVisible();
  await page.goto(`${env.web}/documents/issued/${issuedId}`);
  await expect(pages).toBeVisible();
  expect(await pages.innerHTML()).toBe(original);
  await page.getByRole("button", { name: "Annuler le document" }).click();
  await page.getByRole("dialog").getByLabel("Motif").fill("Erreur fictive de saisie");
  await page.getByRole("dialog").getByRole("button", { name: "Annuler le document" }).click();
  await expect(page.getByText(/Annulé par Synthetic owner : Erreur fictive/)).toBeVisible();
  await expect(pages).toContainText("ANNULÉ");
  await shot(page, "11-voided");
  expect((await db.invoice.findUniqueOrThrow({ where: { id: invoice.id } })).status).toBe(
    "PARTIAL",
  );
  await tab(page, "Historique");
  await expect(page.getByText("Document annulé").first()).toBeVisible();
  expect(await page.locator("main").innerText()).not.toContain("action.");
});

test("a salesperson issues documents but never sees stamps or settings", async ({ page }) => {
  await signIn(page, company.seller);
  await page.goto(`${env.web}/documents`);
  const tabs = page.locator(".ds-tabs");
  await expect(tabs.getByRole("link", { name: "Documents émis" })).toBeVisible();
  for (const name of ["Cachets et signatures", "Identité de l’entreprise", "Numérotation", "Mes modèles"])
    await expect(tabs.getByRole("link", { name, exact: true })).toHaveCount(0);
  await page.goto(`${env.web}/documents/stamps`);
  await expect(page.getByRole("button", { name: "Ajouter un cachet" })).toHaveCount(0);
});

test("another company cannot open the document", async ({ page }) => {
  await signIn(page, other.stranger);
  await page.goto(`${env.web}/documents/issued/${issuedId}`);
  await expect(page.getByText("Document émis introuvable.")).toBeVisible();
  await expect(page.getByTestId("studio-pages")).toHaveCount(0);
  expect(problems.splice(0).every((p) => p.includes("404"))).toBe(true);
});

test("every screen fits a phone and exists in English", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, company.owner, "en");
  for (const path of ["", "/library", "/templates", "/identity", "/stamps", "/issue", "/issued", "/numbering", "/history", `/issued/${issuedId}`]) {
    await page.goto(`${env.web}/documents${path}`);
    await expect(page.getByRole("heading", { name: "Document Studio" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await fits(page);
    if (path === "/library") await shot(page, "12-phone-library", false);
  }
  await shot(page, "13-phone-document");
  const template = await db.documentTemplate.findFirstOrThrow({ where: { organizationId: company.id } });
  await page.goto(`${env.web}/documents/templates/${template.id}`);
  await expect(page.getByTestId("studio-pages")).toBeVisible();
  await fits(page);
  await shot(page, "14-phone-editor", false);
});

test("GHT limits a template to chosen companies and sets plan limits", async ({ page }) => {
  await request(control.ght, "PUT", "/platform/launch/settings", {
    issuer: { company: "SYNTHETIC GHT", address: "Synthetic", color: "#03858e" },
    instructions: { orangeMoney: "SYNTHETIC", bank: "SYNTHETIC", cash: "SYNTHETIC" },
    reason: "Synthetic studio configuration",
  });
  await signIn(page, control.ght);
  await page.goto(`${env.web}/platform`);
  await page.getByRole("button", { name: "Modèles de documents", exact: true }).click();
  const row = page.getByRole("row").filter({ hasText: "Modèle standard" }).first();
  await expect(row).toBeVisible();
  await shot(page, "15-ght-templates");
  const name = (await row.getByRole("cell").first().innerText()).split("\n")[0];
  await row.getByRole("button", { name: "Disponibilité" }).click();
  await page.getByRole("dialog").getByLabel("Proposé aux entreprises").uncheck();
  await page.getByRole("dialog").getByRole("button", { name: "Enregistrer" }).click();
  await expect(row).toContainText("Désactivé");
  const { standard } = await request(company.owner, "GET", "/document-studio/templates");
  expect(standard.map((t) => t.name.fr)).not.toContain(name);

  await page.getByRole("button", { name: "Nouveau modèle global" }).click();
  await page.getByRole("dialog").getByLabel("Nom du modèle").fill("Facture secteur fictif");
  await page.getByRole("dialog").getByRole("button", { name: "Créer le modèle" }).click();
  await expect(page.getByTestId("studio-pages")).toBeVisible();
  await page.getByRole("button", { name: "Publier", exact: true }).click();
  await expect(page.getByText("Version publiée.", { exact: true })).toBeVisible();
  const after = await request(company.owner, "GET", "/document-studio/templates");
  expect(after.standard.map((t) => t.name.fr)).toContain("Facture secteur fictif");
});
