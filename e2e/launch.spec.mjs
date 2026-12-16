import { test, expect } from "@playwright/test";
import { randomBytes, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { readFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";
import { state, emailLink } from "./support.mjs";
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
  throw Error("Launch fixtures require the disposable local browser schema");
url.searchParams.set("schema", env.schema);
const db = new PrismaClient({ datasourceUrl: url.toString() });
const people = {},
  png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jS1sAAAAASUVORK5CYII=",
    "base64",
  );
test.beforeAll(async () => {
  const org = await db.organization.upsert({
    where: { slug: `ght-launch-${env.run}` },
    create: {
      name: "SYNTHETIC GHT Control",
      slug: `ght-launch-${env.run}`,
      status: "ACTIVE",
    },
    update: {},
  });
  for (const [key, roleKey] of [
    ["admin", "platform_super_admin"],
    ["finance", "platform_finance"],
    ["collector", "platform_collector"],
  ]) {
    const definition = getSystemRole(roleKey),
      password = `Synthetic-${env.schema}-${key}`;
    const user = await db.user.upsert({
      where: { email: `${key}.${env.run}@launch-browser.test` },
      create: {
        email: `${key}.${env.run}@launch-browser.test`,
        firstName: "Synthetic",
        lastName: key,
        passwordHash: await argon2.hash(password),
      },
      update: {},
    });
    const role = await db.role.upsert({
      where: {
        organizationId_name: { organizationId: org.id, name: definition.name },
      },
      create: {
        organizationId: org.id,
        name: definition.name,
        systemKey: definition.key,
        permissions: definition.permissions,
        dataScope: definition.dataScope,
      },
      update: {},
    });
    await db.organizationUser.upsert({
      where: {
        organizationId_userId: { organizationId: org.id, userId: user.id },
      },
      create: { organizationId: org.id, userId: user.id, roleId: role.id },
      update: {},
    });
    people[key] = { email: user.email, password, userId: user.id };
  }
});
test.afterAll(() => db.$disconnect());
const labels = {
  en: {
    platform: "GHT administration",
    settings: "GHT payment settings",
    issuer: "Official GHT company name",
    orange: "Orange Money",
    bank: "Bank transfer / deposit",
    cash: "Cash collection",
    reason: "Reason / verification notes",
    save: "Save",
    plans: "Plans & prices",
    key: "Plan identifier",
    planName: "Plan name",
    price: "Six-month base price",
    savePlan: "Save plan",
    companies: "Customer companies",
    create: "Register company & invite administrator",
    name: "Company name",
    slug: "Workspace identifier",
    adminEmail: "Administrator email",
    plan: "Subscription plan",
    billing: "My subscription",
    invoice: "Subscription invoice",
    amount: "Amount",
    reference: "Transaction reference",
    submit: "Submit payment reference",
    evidence: "Payment evidence (PDF, PNG, JPEG; 500 KB maximum)",
    upload: "Upload evidence",
    payments: "Payment verification",
    verify: "Verify funds received",
    refresh: "Refresh",
    agents: "Collection agents",
    user: "GHT staff member",
    registerAgent: "Save agent registration",
    collections: "Cash collections",
    collect: "Record cash received",
    remit: "Cash remittance / deposit reference",
    preview: "Preview",
    close: "Close",
  },
  fr: {
    platform: "Administration GHT",
    settings: "Paiements GHT",
    issuer: "Raison sociale officielle de GHT",
    orange: "Orange Money",
    bank: "Virement / dépôt bancaire",
    cash: "Collecte en espèces",
    reason: "Motif / notes de vérification",
    save: "Enregistrer",
    plans: "Offres et tarifs",
    key: "Identifiant de l’offre",
    planName: "Nom de l’offre",
    price: "Tarif de base pour six mois",
    savePlan: "Enregistrer l’offre",
    companies: "Entreprises clientes",
    create: "Créer l’entreprise et inviter l’administrateur",
    name: "Nom de l’entreprise",
    slug: "Identifiant de l’espace",
    adminEmail: "E-mail de l’administrateur",
    plan: "Offre d’abonnement",
    billing: "Mon abonnement",
    invoice: "Facture d’abonnement",
    amount: "Montant",
    reference: "Référence de transaction",
    submit: "Soumettre la référence de paiement",
    evidence: "Justificatif (PDF, PNG, JPEG ; 500 Ko maximum)",
    upload: "Joindre le justificatif",
    payments: "Vérification des paiements",
    verify: "Vérifier la réception des fonds",
    refresh: "Actualiser",
    agents: "Agents de collecte",
    user: "Collaborateur GHT",
    registerAgent: "Enregistrer l’agent",
    collections: "Collectes en espèces",
    collect: "Enregistrer les espèces reçues",
    remit: "Référence de remise / dépôt des espèces",
    preview: "Aperçu",
    close: "Fermer",
  },
};
async function login(page, person, language) {
  await page.goto(`${env.web}/login`);
  await page.evaluate(
    (lang) => localStorage.setItem("operix.locale", lang),
    language,
  );
  await page.reload();
  await page
    .getByLabel(language === "fr" ? "E-mail professionnel" : "Work email", {
      exact: true,
    })
    .fill(person.email);
  await page
    .getByLabel(language === "fr" ? "Mot de passe" : "Password", {
      exact: true,
    })
    .fill(person.password);
  await page
    .getByRole("button", {
      name: language === "fr" ? "Se connecter" : "Sign in",
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("button", {
      name: language === "fr" ? "Se déconnecter" : "Sign out",
      exact: true,
    }),
  ).toBeVisible();
}
async function registerCompany(page, L, name, slug, email, planKey) {
  await page.getByRole("button", { name: L.companies, exact: true }).click();
  await page.getByLabel(L.name, { exact: true }).fill(name);
  await page.getByLabel(L.slug, { exact: true }).fill(slug);
  await page.getByLabel(L.adminEmail, { exact: true }).fill(email);
  await page
    .getByLabel(L.plan, { exact: true })
    .selectOption({ label: `${planKey} · GNF` });
  await page.getByRole("button", { name: L.create, exact: true }).click();
  await expect(
    page.getByRole("cell", { name: `${name} ${slug}`, exact: true }),
  ).toBeVisible();
}
for (const language of ["en", "fr"])
  test(`controlled launch: onboarding, bank approval and agent cash in ${language}`, async ({
    browser,
    page,
  }) => {
    const L = labels[language],
      run = randomUUID().slice(0, 8),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    mkdirSync("e2e/evidence/launch", { recursive: true });
    await login(page, people.admin, language);
    await page.getByRole("link", { name: L.platform, exact: true }).click();
    await page.getByRole("button", { name: L.settings, exact: true }).click();
    await page
      .getByLabel(L.issuer, { exact: true })
      .fill("SYNTHETIC GHT Billing");
    await page
      .getByLabel(L.orange, { exact: true })
      .fill("SYNTHETIC ONLY Orange Money instructions");
    await page
      .getByLabel(L.bank, { exact: true })
      .fill("SYNTHETIC ONLY bank transfer instructions");
    await page
      .getByLabel(L.cash, { exact: true })
      .fill("SYNTHETIC ONLY cash remittance instructions");
    await page
      .getByLabel(L.reason, { exact: true })
      .fill("Synthetic launch payment configuration");
    await page.getByRole("button", { name: L.save, exact: true }).click();
    await page.getByRole("button", { name: L.plans, exact: true }).click();
    const planName = `SYNTHETIC Essential ${run}`;
    await page.getByLabel(L.key, { exact: true }).fill(`essential-${run}`);
    await page.getByLabel(L.planName, { exact: true }).fill(planName);
    await page.getByLabel(L.price, { exact: true }).fill("600");
    await page.getByRole("button", { name: L.savePlan, exact: true }).click();
    await expect(
      page.locator(".lx-record").filter({ hasText: planName }),
    ).toBeVisible();
    const companyName = `SYNTHETIC Retail ${run}`,
      slug = `retail-${run}`,
      email = `retail.${run}@launch-browser.test`,
      customerPassword = `Synthetic-${randomBytes(16).toString("hex")}`;
    await registerCompany(page, L, companyName, slug, email, planName);
    await page.screenshot({
      path: `e2e/evidence/launch/${language}-ght-companies.png`,
      fullPage: true,
      animations: "disabled",
    });
    const company = await db.organization.findUniqueOrThrow({
        where: { slug },
      }),
      invoice = await db.subscriptionInvoice.findFirstOrThrow({
        where: { organizationId: company.id },
      });
    const customerContext = await browser.newContext(),
      customerPage = await customerContext.newPage();
    customerPage.on("pageerror", (e) => errors.push(e.message));
    await customerPage.goto(await emailLink(email, "accept-invite"));
    // Invite screen follows the chosen browser locale before account activation.
    await customerPage.evaluate(
      (lang) => localStorage.setItem("operix.locale", lang),
      language,
    );
    await customerPage.reload();
    const acceptLabels =
      language === "fr"
        ? ["Prénom", "Nom", "Nouveau mot de passe", "Confirmer le mot de passe"]
        : ["First name", "Last name", "New password", "Confirm password"];
    await customerPage
      .getByLabel(acceptLabels[0], { exact: true })
      .fill("Synthetic");
    await customerPage
      .getByLabel(acceptLabels[1], { exact: true })
      .fill("Customer");
    await customerPage
      .getByLabel(acceptLabels[2], { exact: true })
      .fill(customerPassword);
    await customerPage
      .getByLabel(acceptLabels[3], { exact: true })
      .fill(customerPassword);
    await customerPage
      .getByRole("button", {
        name: language === "fr" ? "Activer le compte" : "Activate account",
        exact: true,
      })
      .click();
    await login(customerPage, { email, password: customerPassword }, language);
    await customerPage
      .getByRole("link", { name: L.billing, exact: true })
      .click();
    await customerPage
      .getByLabel(L.invoice, { exact: true })
      .selectOption(invoice.id);
    await customerPage
      .getByLabel(language === "fr" ? "Mode de paiement" : "Payment method", {
        exact: true,
      })
      .selectOption("BANK");
    const reference = `SYNTHETIC-BANK-${run}`;
    await customerPage.getByLabel(L.amount, { exact: true }).fill("100");
    await customerPage.getByLabel(L.reference, { exact: true }).fill(reference);
    await customerPage
      .getByRole("button", { name: L.submit, exact: true })
      .click();
    await customerPage.getByLabel(L.evidence, { exact: true }).setInputFiles({
      name: "synthetic-proof.png",
      mimeType: "image/png",
      buffer: png,
    });
    await customerPage
      .getByRole("button", { name: L.upload, exact: true })
      .click();
    await expect(
      customerPage.getByRole("button", {
        name: /Télécharger image\/png|Download image\/png/,
      }),
    ).toBeVisible();
    await customerPage.setViewportSize({ width: 390, height: 844 });
    await customerPage.screenshot({
      path: `e2e/evidence/launch/${language}-customer-payment-mobile.png`,
      fullPage: true,
      animations: "disabled",
    });
    expect(
      await customerPage.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await customerPage.setViewportSize({ width: 1280, height: 900 });
    const financeContext = await browser.newContext(),
      financePage = await financeContext.newPage();
    await login(financePage, people.finance, language);
    await financePage
      .getByRole("link", { name: L.platform, exact: true })
      .click();
    await financePage
      .getByRole("button", { name: L.payments, exact: true })
      .click();
    const paymentCard = financePage
      .locator(".lx-record")
      .filter({ hasText: reference });
    await paymentCard
      .getByRole("button", { name: L.payments, exact: true })
      .click();
    await paymentCard
      .getByLabel(L.reason, { exact: true })
      .fill("Synthetic bank funds independently checked");
    await paymentCard
      .getByRole("button", { name: L.verify, exact: true })
      .click();
    await expect(paymentCard).toContainText(
      language === "fr" ? "Vérifié par la finance" : "Finance verified",
    );
    await financePage.screenshot({
      path: `e2e/evidence/launch/${language}-finance-verified.png`,
      fullPage: true,
      animations: "disabled",
    });
    await customerPage
      .getByRole("button", { name: L.refresh, exact: true })
      .click();
    await expect(customerPage.locator("main")).toContainText(
      language === "fr" ? "Actif" : "Active",
    );
    await expect(customerPage.locator(".lx-payment-status")).toContainText(
      language === "fr" ? "Vérifié par la finance" : "Finance verified",
    );
    expect(
      await customerPage
        .getByRole("link", {
          name: /AI Assistant|Assistant IA|AI Agent|Agent IA/,
        })
        .count(),
    ).toBe(0);
    await customerPage
      .getByRole("button", { name: L.preview, exact: true })
      .first()
      .click();
    await expect(customerPage.locator(".cx-document")).toContainText("100 GNF");
    await customerPage.emulateMedia({ media: "print" });
    expect(
      await customerPage
        .locator(".cx-document")
        .evaluate((el) => getComputedStyle(el).visibility),
    ).toBe("visible");
    expect(
      await customerPage
        .locator(".cx-document h2")
        .evaluate((el) => getComputedStyle(el).visibility),
    ).toBe("visible");
    await customerPage.pdf({
      path: `e2e/evidence/launch/${language}-subscription-invoice.pdf`,
      format: "A4",
      printBackground: true,
    });
    await customerPage.emulateMedia({ media: "screen" });
    await page.getByRole("button", { name: L.agents, exact: true }).click();
    await page
      .getByLabel(L.user, { exact: true })
      .selectOption(people.collector.userId);
    await page
      .getByRole("button", { name: L.registerAgent, exact: true })
      .click();
    const cashName = `SYNTHETIC Cash ${run}`,
      cashSlug = `cash-${run}`;
    await registerCompany(
      page,
      L,
      cashName,
      cashSlug,
      `cash.${run}@launch-browser.test`,
      planName,
    );
    const cashCompany = await db.organization.findUniqueOrThrow({
        where: { slug: cashSlug },
      }),
      cashInvoice = await db.subscriptionInvoice.findFirstOrThrow({
        where: { organizationId: cashCompany.id },
      });
    const collectorContext = await browser.newContext(),
      collectorPage = await collectorContext.newPage();
    await login(collectorPage, people.collector, language);
    await collectorPage
      .getByRole("link", { name: L.platform, exact: true })
      .click();
    await collectorPage
      .getByLabel(L.invoice, { exact: true })
      .selectOption(cashInvoice.id);
    await collectorPage.getByLabel(L.amount, { exact: true }).fill("100");
    const cashReference = `SYNTHETIC-CASH-${run}`;
    await collectorPage
      .getByLabel(L.reference, { exact: true })
      .fill(cashReference);
    await collectorPage
      .getByRole("button", { name: L.collect, exact: true })
      .click();
    await expect(collectorPage.locator(".cx-document")).toContainText(
      "GHT-CASH-",
    );
    await expect(collectorPage.locator(".cx-document")).toContainText(
      "awaiting independent",
    );
    await collectorPage.screenshot({
      path: `e2e/evidence/launch/${language}-cash-receipt.png`,
      fullPage: true,
      animations: "disabled",
    });
    expect(
      (
        await db.subscription.findFirstOrThrow({
          where: { organizationId: cashCompany.id },
        })
      ).status,
    ).toBe("AWAITING_PAYMENT");
    await financePage
      .getByRole("button", { name: L.refresh, exact: true })
      .click();
    const cashCard = financePage
      .locator(".lx-record")
      .filter({ hasText: cashReference });
    await cashCard
      .getByRole("button", { name: L.payments, exact: true })
      .click();
    await cashCard
      .getByLabel(L.reason, { exact: true })
      .fill("Synthetic cash remittance independently checked");
    await cashCard
      .getByLabel(L.remit, { exact: true })
      .fill(`SYNTHETIC-DEPOSIT-${run}`);
    await cashCard.getByRole("button", { name: L.verify, exact: true }).click();
    await expect(cashCard).toContainText(
      language === "fr" ? "Vérifié par la finance" : "Finance verified",
    );
    expect(
      (
        await db.subscription.findFirstOrThrow({
          where: { organizationId: cashCompany.id },
        })
      ).status,
    ).toBe("ACTIVE");
    expect(errors).toEqual([]);
    mkdirSync("e2e/evidence/guinea", { recursive: true });
    await customerPage
      .getByRole("button", { name: L.close, exact: true })
      .click();
    await expect(
      customerPage.getByRole("checkbox", {
        name:
          language === "fr"
            ? "Recevoir les notifications commerciales par e-mail"
            : "Receive commercial notifications by email",
        exact: true,
      }),
    ).toBeVisible();
    await customerPage.screenshot({
      path: `e2e/evidence/guinea/${language}-subscription-dashboard.png`,
      fullPage: true,
      animations: "disabled",
    });
    // The paying company sets itself up: its establishment, then a colleague.
    const T =
      language === "fr"
        ? {
            team: "Équipe et accès",
            add: "Ajouter un établissement",
            name: "Nom de l’établissement",
            usage: "1 sur 1 inclus dans votre offre",
            full: "La limite d’établissements de votre offre est atteinte",
            invite: "Inviter un membre",
            role: "Rôle",
            accountant: "Comptable",
            stock: "Gestionnaire de stock",
          }
        : {
            team: "Team & access",
            add: "Add an establishment",
            name: "Establishment name",
            usage: "1 of 1 included in your plan",
            full: "Your plan’s establishment limit is reached",
            invite: "Invite staff",
            role: "Role",
            accountant: "Accountant",
            stock: "Stock manager",
          };
    await customerPage
      .getByRole("link", { name: T.team, exact: true })
      .click();
    const addSite = customerPage.getByRole("button", {
      name: T.add,
      exact: true,
    });
    await addSite.click();
    const siteDialog = customerPage.getByRole("dialog");
    await siteDialog.getByLabel(T.name).fill("Dépôt Kaloum");
    await siteDialog.getByRole("button", { name: T.add, exact: true }).click();
    await expect(siteDialog).toBeHidden();
    await expect(customerPage.locator("main")).toContainText("DEPOT-KALOUM");
    await expect(customerPage.locator("main")).toContainText(T.usage);
    await expect(customerPage.locator("main")).toContainText(T.full);
    await expect(addSite).toBeDisabled();
    await customerPage.screenshot({
      path: `e2e/evidence/launch/${language}-establishments.png`,
      fullPage: true,
      animations: "disabled",
    });
    await customerPage
      .locator("main")
      .getByRole("button", { name: T.invite })
      .first()
      .click();
    const inviteDialog = customerPage.getByRole("dialog");
    const roleSelect = inviteDialog.getByLabel(T.role);
    await roleSelect.selectOption({ label: T.accountant });
    await expect(inviteDialog).toContainText("Dépôt Kaloum");
    // Essential has no stock, so no stock role is offered.
    await expect(
      roleSelect.locator("option", { hasText: T.stock }),
    ).toHaveCount(0);
    await customerPage.keyboard.press("Escape");
    expect(errors).toEqual([]);
    await customerContext.close();
    await financeContext.close();
    await collectorContext.close();
  });

for (const language of ["fr", "en"])
  test(`Guinea landing inquiries and private GHT policy in ${language}`, async ({
    page,
    browser,
  }) => {
    const fr = language === "fr";
    await page.goto(env.web);
    await expect(page.locator("html")).toHaveAttribute("lang", "fr");
    await page.locator(".px-lang select").selectOption(language);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      fr
        ? "Gérez mieux. Grandissez plus."
        : "Manage everything. Grow everywhere.",
    );
    await expect(page.locator(".gx-plan")).toHaveCount(4);
    await expect(page.locator(".gx-recommended")).toContainText("Professional");
    await expect(page.locator(".gx-price").first()).toHaveText(
      fr ? "Tarif sur demande" : "Pricing on request",
    );
    expect(await page.locator("body").innerText()).not.toMatch(
      /100[\s,.]?000\s*GNF|250[\s,.]?000\s*GNF|620\s*24\s*48\s*26/,
    );
    const catalog = await page.request.get(
      `${env.api}/api/v1/public/commercial/catalog`,
    );
    expect(catalog.status()).toBe(200);
    expect(await catalog.text()).not.toMatch(
      /monthlyPrice|sixMonthPrice|instructions/,
    );
    mkdirSync("e2e/evidence/guinea", { recursive: true });
    await page.screenshot({
      path: `e2e/evidence/guinea/${language}-landing-desktop.png`,
      fullPage: true,
      animations: "disabled",
    });
    await page.setViewportSize({ width: 390, height: 844 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: `e2e/evidence/guinea/${language}-landing-mobile.png`,
      fullPage: true,
      animations: "disabled",
    });
    await page
      .locator(".px-lp-ctas")
      .getByRole("button", {
        name: fr ? "Demander une démonstration" : "Request a demo",
        exact: true,
      })
      .click();
    await expect(page.locator("#px-lp-contact")).toBeFocused();
    const form = page.locator(".gx-inquiry"),
      company = `SYNTHETIC ${language} Prospect ${randomUUID()}`;
    await form
      .getByLabel(fr ? "Entreprise" : "Company name", { exact: true })
      .fill(company);
    await form
      .getByLabel(fr ? "Nom du contact" : "Contact name", { exact: true })
      .fill("Synthetic prospect");
    await form
      .getByLabel(fr ? "Téléphone" : "Telephone", { exact: true })
      .fill("+224 600 000 000");
    await form
      .getByLabel(fr ? "E-mail" : "Email", { exact: true })
      .fill(`prospect.${randomUUID()}@browser.test`);
    await form
      .getByLabel(fr ? "Fonctionnalités requises" : "Required functionality", {
        exact: true,
      })
      .fill("inventory, invoices");
    const submitted = page.waitForResponse(
      (r) =>
        r.url().endsWith("/public/commercial/inquiries") &&
        r.request().method() === "POST",
    );
    await form
      .getByRole("button", {
        name: fr ? "Envoyer la demande" : "Send request",
        exact: true,
      })
      .click();
    expect((await submitted).status()).toBe(201);
    await expect(page.locator(".gx-success")).toContainText(
      fr ? "Demande enregistrée" : "Request recorded",
    );
    const context = await browser.newContext(),
      adminPage = await context.newPage();
    await login(adminPage, people.admin, language);
    await adminPage
      .getByRole("link", { name: labels[language].platform, exact: true })
      .click();
    await adminPage
      .getByRole("button", {
        name: fr ? "Demandes commerciales" : "Commercial inquiries",
        exact: true,
      })
      .click();
    const lead = adminPage.locator(".lx-record").filter({ hasText: company });
    await expect(lead).toBeVisible();
    await lead
      .getByRole("combobox", {
        name: fr ? "Statut commercial" : "Commercial status",
        exact: true,
      })
      .selectOption("DEMO_SCHEDULED");
    await lead
      .getByLabel(fr ? "Message complémentaire" : "Additional message", {
        exact: true,
      })
      .fill("Synthetic demo scheduled");
    const savedStage = adminPage.waitForResponse(
      (r) =>
        r.url().includes("/commercial/leads/") &&
        r.request().method() === "PUT",
    );
    await lead
      .getByRole("button", {
        name: fr ? "Envoyer la demande" : "Send request",
        exact: true,
      })
      .click();
    expect((await savedStage).status()).toBe(200);
    expect(
      (
        await db.businessRecord.findFirstOrThrow({
          where: { name: company, module: "leads" },
        })
      ).data.stage,
    ).toBe("DEMO_SCHEDULED");
    await expect(lead.getByRole("combobox")).toHaveValue("DEMO_SCHEDULED");
    await adminPage.screenshot({
      path: `e2e/evidence/guinea/${language}-ght-inquiries.png`,
      fullPage: true,
      animations: "disabled",
    });
    await adminPage
      .getByRole("button", {
        name: fr ? "Politique commerciale" : "Commercial policy",
        exact: true,
      })
      .click();
    await expect(
      adminPage.getByRole("checkbox", {
        name: fr ? "Afficher les prix publiquement" : "Display public prices",
      }),
    ).not.toBeChecked();
    await adminPage.screenshot({
      path: `e2e/evidence/guinea/${language}-ght-policy.png`,
      fullPage: true,
      animations: "disabled",
    });
    await adminPage
      .getByRole("button", { name: labels[language].plans, exact: true })
      .click();
    const initialized = adminPage.waitForResponse(
      (r) =>
        r.url().endsWith("/commercial/initialize-plans") &&
        r.request().method() === "POST",
    );
    const refreshedPlans = adminPage.waitForResponse(
      (r) =>
        r.url().endsWith("/platform/plans") && r.request().method() === "GET",
    );
    await adminPage
      .getByRole("button", {
        name: fr
          ? "Initialiser les offres Guinée sans modifier les offres existantes"
          : "Initialize Guinea plans without changing existing plans",
        exact: true,
      })
      .click();
    expect((await initialized).status()).toBe(201);
    await refreshedPlans;
    await expect(
      adminPage.locator(".lx-record").filter({ hasText: "Professional" }),
    ).toBeVisible();
    const key = `synthetic-price-${randomUUID()}`;
    await adminPage.getByLabel(labels[language].key, { exact: true }).fill(key);
    await adminPage
      .getByLabel(labels[language].planName, { exact: true })
      .fill(`SYNTHETIC Monthly price ${language}`);
    await adminPage
      .getByLabel(
        fr
          ? "Prix mensuel convenu (facultatif)"
          : "Agreed monthly price (optional)",
        { exact: true },
      )
      .fill("123456");
    const savedPrice = adminPage.waitForResponse(
      (r) =>
        r.url().endsWith("/platform/plans") && r.request().method() === "POST",
    );
    await adminPage
      .getByRole("button", { name: labels[language].savePlan, exact: true })
      .click();
    expect((await savedPrice).status()).toBe(201);
    expect(
      (
        await db.subscriptionPlan.findUniqueOrThrow({ where: { key } })
      ).sixMonthPrice.toFixed(),
    ).toBe("740736");
    await expect(
      adminPage
        .locator(".lx-record")
        .filter({ hasText: `SYNTHETIC Monthly price ${language}` }),
    ).toBeVisible();
    await adminPage.screenshot({
      path: `e2e/evidence/guinea/${language}-ght-plans.png`,
      fullPage: true,
      animations: "disabled",
    });
    await context.close();
  });
