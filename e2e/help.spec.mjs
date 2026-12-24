import { test, expect } from "@playwright/test";
import { createRequire } from "node:module";
import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";
import { randomBytes, randomUUID } from "node:crypto";
import { state, watchPage } from "./support.mjs";

/**
 * The Help button: each person sees instructions only for what they can open and do.
 * With HELP_SCREENSHOTS=1 it also refreshes the guide pictures in public/guide, taken from
 * this invented company. Every name, number and amount below is synthetic.
 */
const env = state();
const req = createRequire(resolve("backend/apps/api/package.json"));
const { PrismaClient } = req("@operix/database");
const { getSystemRole } = req("@operix/permissions");
const argon2 = req("argon2");
const url = new URL(
  process.env.TEST_DATABASE_URL ?? parseEnv(readFileSync("backend/.env", "utf8")).DATABASE_URL,
);
if (!["localhost", "127.0.0.1"].includes(url.hostname) || !/^browser_test_[a-f0-9]{32}$/.test(env.schema))
  throw Error("Disposable local schema required");
url.searchParams.set("schema", env.schema);
const db = new PrismaClient({ datasourceUrl: url.toString() });
test.afterAll(() => db.$disconnect());
test.describe.configure({ mode: "serial" });

const PICTURES = process.env.HELP_SCREENSHOTS === "1";
const password = `Synthetic-${randomBytes(16).toString("hex")}`;
const people = {};
let org, branch, quotation, project, order;

async function call(who, method, path, body) {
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
      "x-organization-id": org.id,
    },
    body: body && JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw Error(`${method} ${path}: ${res.status} ${text}`);
  return JSON.parse(text || "null");
}

test.beforeAll(async () => {
  const run = randomUUID();
  org = await db.organization.create({
    data: {
      name: "Entreprise Exemple SARL",
      slug: `help-${run}`,
      status: "ACTIVE",
      timezone: "Africa/Conakry",
      settings: { business: { language: "fr", format: "A4", industry: "general" } },
    },
  });
  for (const module of await db.module.findMany())
    await db.organizationModule.create({ data: { organizationId: org.id, moduleId: module.id } });
  branch = await db.branch.create({
    data: { organizationId: org.id, name: "Conakry", code: "GN", country: "GN", currency: "GNF", timezone: "Africa/Conakry" },
  });
  const person = async (key, firstName, roleKey, isOwner = false) => {
    const definition = getSystemRole(roleKey);
    const role = await db.role.create({
      data: {
        organizationId: org.id, name: definition.name, systemKey: definition.key,
        dataScope: definition.dataScope, permissions: definition.permissions,
      },
    });
    const user = await db.user.create({
      data: {
        email: `${key}.${run}@browser.test`, firstName, lastName: "Exemple",
        passwordHash: await argon2.hash(password),
      },
    });
    await db.organizationUser.create({
      data: { organizationId: org.id, userId: user.id, roleId: role.id, branchIds: isOwner ? [] : [branch.id], isOwner },
    });
    people[key] = { id: user.id, email: user.email };
  };
  await person("owner", "Mariam", "company_owner", true);
  await person("employee", "Aminata", "employee");
  const owner = people.owner;

  const customer = await call(owner, "POST", "/records", {
    module: "customers", type: "company", name: "Client Exemple SARL", status: "ACTIVE",
    branchId: branch.id, data: { phone: "+224 600 00 00 01", address: "Quartier Exemple, Conakry" },
  });
  quotation = await call(owner, "POST", "/quotations", {
    customerId: customer.id, title: "Rénovation des bureaux", currency: "GNF", taxRate: "18", notes: "",
    items: [
      { description: "Peinture des murs", quantity: "120", unitPrice: "25000" },
      { description: "Pose de carrelage", quantity: "40", unitPrice: "90000" },
    ],
  });
  project = await call(owner, "POST", "/records", {
    module: "projects", type: "project", name: "Bureaux Exemple",
    data: { customerId: customer.id },
  });
  await call(owner, "POST", "/records", {
    module: "tasks", type: "task", name: "Préparer les murs", status: "PENDING", branchId: branch.id,
    data: { projectId: project.id, priority: "high", assigneeUserId: people.employee.id },
  });
  const invoice = (dueAt, items) =>
    call(owner, "POST", "/commercial/invoices", {
      requestId: randomUUID(), customerId: customer.id, branchId: branch.id, currency: "GNF", taxRate: "18",
      kind: "invoice", dueAt, items,
    });
  await invoice("2026-01-31", [{ description: "Peinture des murs", unit: "m²", quantity: "120", unitPrice: "25000" }]);
  const paid = await invoice("2030-01-31", [{ description: "Pose de carrelage", unit: "m²", quantity: "40", unitPrice: "90000" }]);
  const payment = await call(owner, "POST", "/finance/payments", {
    amount: "4248000", method: "Orange Money", reference: "OM-EXEMPLE", number: `PAY-${randomUUID().slice(0, 8)}`,
    receivedAt: new Date().toISOString(), currency: "GNF", customerId: customer.id, branchId: branch.id,
    allocations: [{ invoiceId: paid.id, amount: "4248000" }],
  });
  await call(owner, "POST", `/finance/payments/${payment.id}/verify`);
  const items = [];
  for (const [code, name, minimumStock, cost, salePrice, quantity] of [
    ["PEI-001", "Peinture blanche 20 L", "5", "350000", "420000", "3"],
    ["CAR-002", "Carreau 60 × 60", "20", "45000", "60000", "180"],
  ]) {
    const item = await call(owner, "POST", "/inventory/items", {
      code, name, category: "Matériaux", unit: "piece", currency: "GNF", branchId: branch.id, minimumStock, cost, salePrice,
    });
    await call(owner, "POST", `/inventory/items/${item.id}/movements`, { type: "INITIAL", quantity, idempotencyKey: randomUUID() });
    items.push(item);
  }
  const supplier = await call(owner, "POST", "/records", {
    module: "suppliers", type: "supplier", name: "Grossiste Exemple", branchId: branch.id,
    data: { phone: "+224 600 00 00 09", city: "Conakry", category: "Matériaux" },
  });
  for (const [name, stage] of [["Boutique Exemple", "qualified"], ["Hôtel Exemple", "new"]])
    await call(owner, "POST", "/records", {
      module: "leads", type: "lead", name, branchId: branch.id,
      data: { contactName: "Mariam Exemple", phone: "+224 600 00 00 07", stage, estimatedValue: "2500000", currency: "GNF" },
    });
  order = await call(owner, "POST", "/records", {
    module: "purchase-orders", type: "purchase_order", name: "Réassort", branchId: branch.id,
    data: { supplierId: supplier.id, currency: "GNF", items: [{ itemId: items[0].id, quantity: "20", unitPrice: "350000" }] },
  });
  await call(owner, "POST", `/purchase-orders/${order.id}/send`, {});
  const slip = (number, start, end) =>
    db.businessRecord.create({
      data: {
        organizationId: org.id, branchId: branch.id, module: "payslips", type: "payslip", status: "APPROVED",
        name: "Aminata Exemple", number,
        data: {
          userId: people.employee.id, periodStart: start, periodEnd: end, payDate: end, currency: "GNF",
          earnings: [{ label: "Salaire de base", amount: "2500000" }, { label: "Prime de transport", amount: "150000" }],
          deductions: [{ label: "Avance sur salaire", amount: "300000" }],
          gross: "2650000", totalDeductions: "300000", net: "2350000", notes: null,
        },
        createdBy: owner.id, updatedBy: owner.id,
      },
    });
  await slip("EX-PSL-1", "2026-10-01", "2026-10-31");
  await slip("EX-PSL-2", "2026-11-01", "2026-11-30");
  const month = new Date().toISOString().slice(0, 7);
  for (const [day, minutes, status] of [["01", 480, "COMPLETED"], ["02", 450, "PENDING"]]) {
    const at = new Date(`${month}-${day}T08:00:00Z`);
    await db.businessRecord.create({
      data: {
        organizationId: org.id, branchId: branch.id, module: "attendance", type: "shift", name: "Shift", status,
        data: {
          checkIn: { capturedAt: at.toISOString(), geofenceResult: "inside" },
          checkOut: { capturedAt: new Date(at.getTime() + minutes * 60000).toISOString() },
          durationMinutes: minutes,
        },
        createdBy: people.employee.id, updatedBy: people.employee.id, createdAt: at,
      },
    });
  }
});

async function signIn(page, who, language) {
  await page.addInitScript((value) => localStorage.setItem("operix.locale", value), language);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`${env.web}/login`);
  await page.locator("input[type=email]").fill(who.email);
  await page.locator("input[type=password]").fill(password);
  await page.locator("form button[type=submit], form button.px-btn-primary").first().click();
  await expect(page.locator(".px-role-menu")).toBeVisible();
}
/** Open a page and wait until it has finished loading its data. */
async function open(page, path) {
  await page.goto(`${env.web}${path}`);
  await expect(page.locator("#px-main h1").first()).toBeVisible();
  await expect(page.locator('#px-main [role="status"].px-state, #px-main [aria-busy="true"]')).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
}
async function picture(page, id, language) {
  if (!PICTURES) return;
  // Through the CSSOM: the production security policy refuses injected style elements.
  await page.evaluate(() =>
    document.querySelectorAll(".px-help-btn, .px-toasts").forEach((e) => (e.style.display = "none")),
  );
  await page.mouse.move(0, 0);
  mkdirSync("public/guide", { recursive: true });
  await page.screenshot({ path: `public/guide/${id}-${language}.jpg`, type: "jpeg", quality: 70, animations: "disabled" });
}
const help = (page) => page.getByRole("dialog", { name: /^(Aide|Help)$/ });
const topics = (page) => help(page).locator(".px-help-topic > summary").allTextContents();

test("the owner gets help for the page they are on, and for every area they can open", async ({ page }) => {
  const problems = [];
  watchPage(page, problems);
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page, people.owner, "fr");
  await open(page, "/customers");
  await page.getByRole("button", { name: "Aide", exact: true }).click();
  const dialog = help(page);
  await expect(dialog).toBeVisible();
  // The page the person is on comes first, already open.
  const current = dialog.getByRole("region", { name: "Sur cette page" });
  await expect(current.locator(".px-help-topic")).toHaveAttribute("open", "");
  await expect(current).toContainText("Clients");
  await expect(current).toContainText("« Nouveau client »");
  // The picture is served by Operix itself, so the production security policy allows it.
  const shot = current.locator("img.px-help-picture");
  await shot.scrollIntoViewIfNeeded();
  await expect.poll(() => shot.evaluate((img) => img.complete && img.naturalWidth)).toBeGreaterThan(0);
  await expect(shot).toHaveAttribute("alt", "Exemple de l’écran Clients, avec des données fictives");
  expect(await topics(page)).toEqual([
    "Clients", "Tableau de bord", "Prospects", "Devis", "Factures et paiements", "Documents personnalisés",
    "Projets", "Tâches", "Mes présences", "Mes bulletins de paie", "Bulletins de paie",
    "Équipe et accès", "Mon abonnement", "Produits et stocks", "Fournisseurs", "Bons de commande", "Rapports", "Mon compte",
  ]);
  // Only GHT staff get the administration guide.
  await expect(dialog).not.toContainText("Administration GHT");
  await dialog.locator("summary", { hasText: "Équipe et accès" }).click();
  await expect(dialog.locator('[data-topic="team"]')).toContainText("« Inviter un membre »");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  // The guide follows the language of the screens.
  await page.addInitScript(() => localStorage.setItem("operix.locale", "en"));
  await open(page, "/quotations");
  await page.getByRole("button", { name: "Help", exact: true }).click();
  await expect(help(page).getByRole("region", { name: "On this page" })).toContainText("“Mark as sent”");
  await help(page).getByRole("button", { name: "Close", exact: true }).click();
  await expect(help(page)).toBeHidden();
  expect(problems).toEqual([]);
});

test("an employee sees only their own areas and only the steps they may do", async ({ page }) => {
  const problems = [];
  watchPage(page, problems);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, people.employee, "fr");
  await open(page, "/my-payslips");
  await page.getByRole("button", { name: "Aide", exact: true }).click();
  await expect(help(page).getByRole("region", { name: "Sur cette page" })).toContainText("Mes bulletins de paie");
  expect(await topics(page)).toEqual([
    "Mes bulletins de paie", "Tableau de bord", "Documents personnalisés", "Tâches", "Mes présences", "Mon compte",
  ]);
  const dialog = help(page);
  for (const hidden of ["Clients", "Équipe et accès", "« Nouveau client »", "« Émettre le document »", "« Attribuée à »"])
    await expect(dialog).not.toContainText(hidden);
  // The panel fits a phone screen.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const box = await dialog.boundingBox();
  expect(box.width).toBeLessThanOrEqual(390);
  mkdirSync("e2e/evidence/help", { recursive: true });
  await page.screenshot({ path: "e2e/evidence/help/employee-phone-fr.png" });
  expect(problems).toEqual([]);
});

test("guide pictures are refreshed from the invented company", async ({ page }) => {
  test.skip(!PICTURES, "Run with HELP_SCREENSHOTS=1 to refresh the pictures");
  await page.setViewportSize({ width: 1280, height: 800 });
  for (const language of ["fr", "en"]) {
    await page.context().clearCookies();
    await page.evaluate(() => localStorage.clear()).catch(() => {});
    await signIn(page, people.owner, language);
    for (const [id, path] of [
      ["dashboard", "/dashboard"], ["customers", "/customers"], ["quotations", `/quotations/${quotation.id}`],
      ["commercial", "/commercial"], ["documents", "/documents"], ["projects", `/projects/${project.id}`],
      ["tasks", "/tasks"], ["payslips", "/payslips"], ["team", "/team"],
      ["inventory", "/inventory"], ["account", "/account"], ["leads", "/leads"], ["suppliers", "/suppliers"],
      ["purchase-orders", `/purchase-orders?open=${order.id}`], ["reports", "/reports"],
    ]) {
      await open(page, path);
      await picture(page, id, language);
    }
    await page.evaluate(() => localStorage.clear());
    await signIn(page, people.employee, language);
    for (const [id, path] of [["my-attendance", "/my-attendance"], ["my-payslips", "/my-payslips"]]) {
      await open(page, path);
      await picture(page, id, language);
    }
    await page.evaluate(() => localStorage.clear());
  }
});

test("tour of every screen for a visual check", async ({ page }) => {
  test.skip(!PICTURES);
  test.setTimeout(900000);
  mkdirSync("e2e/evidence/tour", { recursive: true });
  const problems = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
  const invoices = await call(people.owner, "GET", "/finance/invoices");
  const customers = await call(people.owner, "GET", "/records/customers?page=1&limit=100");
  const paths = [
    ["dashboard", "/dashboard"], ["invoices", "/commercial"], ["invoice", `/commercial?open=${invoices[0].id}`], ["invoice-new", "/commercial?new=1"],
    ["payments", "/commercial?tab=payments"], ["statement", "/commercial?tab=statement"], ["sales-settings", "/commercial?tab=settings"],
    ["customers", "/customers"], ["customer", `/customers/${customers.data[0].id}`], ["leads", "/leads"], ["quotations", "/quotations"], ["quotation", `/quotations/${quotation.id}`],
    ["quotation-new", "/quotations/new"], ["inventory", "/inventory"], ["product-new", "/inventory?new=1"], ["suppliers", "/suppliers"], ["orders", "/purchase-orders"], ["order", `/purchase-orders?open=${order.id}`],
    ["reports", "/reports"], ["projects", "/projects"], ["project", `/projects/${project.id}`], ["tasks", "/tasks"], ["team", "/team"], ["documents", "/documents"], ["account", "/account"],
  ];
  for (const [size, width, height] of [["pc", 1280, 860], ["phone", 390, 844]]) {
    await page.setViewportSize({ width, height });
    if (size === "pc") {
      await page.goto(env.web);
      await page.screenshot({ path: "e2e/evidence/tour/landing-pc.png", fullPage: true });
      await signIn(page, people.owner, "fr");
    }
    for (const [id, path] of paths) {
      try {
        await page.goto(`${env.web}${path}`);
        await expect(page.locator("#px-main h1").first()).toBeVisible();
        await expect(page.locator('#px-main [role="status"].px-state')).toHaveCount(0, { timeout: 8000 });
      } catch (e) {
        problems.push(`${id}-${size}: ${e.message.slice(0, 200)}`);
      }
      await page.waitForTimeout(350);
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (wide > 0) problems.push(`${id}-${size}: ${wide}px too wide`);
      await page.screenshot({ path: `e2e/evidence/tour/${id}-${size}.png`, fullPage: !/new/.test(id), animations: "disabled" });
    }
    await page.goto(`${env.web}/dashboard`);
    await expect(page.locator("#px-main h1").first()).toBeVisible();
    if (size === "phone") {
      await page.getByRole("button", { name: "Ouvrir le menu" }).click();
      await page.waitForTimeout(350);
      await page.screenshot({ path: "e2e/evidence/tour/menu-phone.png" });
      await page.keyboard.press("Escape");
    }
    await page.keyboard.press("Control+k");
    await page.keyboard.type("exemple");
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `e2e/evidence/tour/find-${size}.png` });
  }
  const { writeFileSync } = await import("node:fs");
  writeFileSync("e2e/evidence/tour/problems.txt", problems.join("\n"));
});
