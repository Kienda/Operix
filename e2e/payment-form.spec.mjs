// Customer payment form and company form behaviour, with the API mocked so each
// GHT payment configuration can be shown without touching stored data.
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

const web =
  process.env.E2E_WEB ??
  JSON.parse(readFileSync("e2e/.state.json", "utf8")).web;
const bank = "SYNTHETIC ONLY bank transfer instructions";
const orange = "SYNTHETIC ONLY Orange Money instructions";
const refused =
  "Official instructions for this payment method are not configured";

const profile = {
  user: { id: "user-1", email: "a@browser.test", firstName: "A", lastName: "B" },
  organization: { id: "org-1", name: "SYNTHETIC Org", slug: "synthetic-org" },
  role: { id: "role-1", name: "Owner" },
  roles: [{ id: "role-1", name: "Owner" }],
  branches: [],
  permissions: [
    "billing.view",
    "billing.submit",
    "platform.organizations.create",
    "platform.organizations.view",
    "platform.billing.view",
  ],
};
const payment = (status) => ({
  id: "payment-1",
  amount: "100000",
  currency: "GNF",
  reference: "TEST-001",
  method: "BANK",
  status,
  createdAt: "2026-12-16T00:00:00.000Z",
  receiptNumber: status === "VERIFIED" ? "GHT-RCT-1" : null,
  evidence: [],
});
const overview = (instructions, payments = []) => ({
  issuer: { company: "SYNTHETIC GHT" },
  instructions,
  subscription: {
    status: "AWAITING_PAYMENT",
    plan: { name: "Starter" },
    currency: "GNF",
  },
  usage: { users: 1, establishments: 0 },
  entitlements: { features: ["finance"], maxUsers: 2, maxBranches: 1 },
  lifecycle: "AWAITING_PAYMENT",
  outstanding: "100000",
  outstandingByCurrency: [{ currency: "GNF", amount: "100000" }],
  upgradeOptions: [],
  history: [],
  invoices: [
    {
      id: "invoice-1",
      number: "GHT-SUB-1",
      amount: "100000",
      currency: "GNF",
      status: "OPEN",
      issuedAt: "2026-12-15T00:00:00.000Z",
      periodMonths: 1,
    },
  ],
  payments,
});

const defaults = {
  "GET /auth/me": [200, profile],
  "GET /billing/notifications": [200, { emailEnabled: true, notifications: [] }],
};
async function open(page, path, routes) {
  const calls = [];
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "*",
      "access-control-allow-methods": "*",
    };
    if (request.method() === "OPTIONS")
      return route.fulfill({ status: 204, headers });
    const url = new URL(request.url()).pathname.split("/api/v1")[1];
    const key = `${request.method()} ${url}`;
    calls.push({ key, body: request.postData() });
    const [status, json] =
      { ...defaults, ...routes }[key] ?? [200, []];
    return route.fulfill({ status, headers, json });
  });
  await page.addInitScript((session) => {
    localStorage.setItem("operix.locale", "fr");
    localStorage.setItem("operix.pilot.session", JSON.stringify(session));
  }, { ...profile, accessToken: "synthetic", refreshToken: "synthetic" });
  await page.goto(`${web}${path}`);
  return calls;
}
const form = (page) =>
  page.locator("form").filter({ hasText: "Soumettre la référence de paiement" });
const methodOf = (page) => page.getByLabel("Mode de paiement", { exact: true });
async function fillAndSubmit(page) {
  await page
    .getByLabel("Facture d’abonnement", { exact: true })
    .selectOption("invoice-1");
  await page.getByLabel("Montant", { exact: true }).fill("100000");
  await page
    .getByLabel("Référence de transaction", { exact: true })
    .fill("TEST-001");
  await form(page).getByRole("button").click();
}

test("only configured payment methods are offered and the only one is selected", async ({
  page,
}) => {
  const calls = await open(page, "/billing", {
    "GET /billing": [200, overview({ bank, orangeMoney: "" })],
    "POST /billing/invoices/invoice-1/payments": [201, payment("PENDING")],
  });
  await expect(methodOf(page)).toHaveValue("BANK");
  await expect(methodOf(page).locator("option")).toHaveText([
    "—",
    "Virement / dépôt bancaire",
  ]);
  await fillAndSubmit(page);
  await expect
    .poll(() => calls.find((c) => c.key.startsWith("POST /billing"))?.body)
    .toContain('"method":"BANK"');
});

test("the customer chooses when several payment methods are configured", async ({
  page,
}) => {
  await open(page, "/billing", {
    "GET /billing": [200, overview({ bank, orangeMoney: orange })],
  });
  await expect(methodOf(page)).toHaveValue("");
  await methodOf(page).selectOption("ORANGE_MONEY");
  await expect(methodOf(page)).toHaveValue("ORANGE_MONEY");
});

test("payment cannot be submitted before GHT configures a method", async ({
  page,
}) => {
  await open(page, "/billing", { "GET /billing": [200, overview({})] });
  await expect(form(page)).toContainText("Contactez GHT avant de payer");
  await expect(form(page).getByRole("button")).toBeDisabled();
});

test("a refused payment is explained in French beside the button and cleared by refresh", async ({
  page,
}) => {
  await open(page, "/billing", {
    "GET /billing": [200, overview({ bank })],
    "POST /billing/invoices/invoice-1/payments": [503, { message: refused }],
  });
  await fillAndSubmit(page);
  await expect(form(page).getByRole("alert")).toHaveText(
    "GHT n’a pas encore configuré ce mode de paiement.",
  );
  await expect(page.getByText(refused)).toHaveCount(0);
  await page.getByRole("button", { name: "Actualiser", exact: true }).click();
  await expect(form(page)).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("a receipt names the payment method in the document language", async ({
  page,
}) => {
  await open(page, "/billing", {
    "GET /billing": [200, overview({ bank }, [payment("VERIFIED")])],
    "GET /billing/payments/payment-1/receipt": [
      200,
      {
        kind: "payment_receipt",
        title: "Reçu de paiement",
        language: "fr",
        format: "A4",
        blank: false,
        number: "GHT-RCT-1",
        issuedDate: "2026-12-16",
        brand: { company: "SYNTHETIC GHT", color: "#07354a" },
        customer: { name: "SYNTHETIC Org" },
        currency: "GNF",
        total: "100000",
        outstanding: "0",
        method: "BANK",
        reference: "TEST-001",
      },
    ],
  });
  await page.getByRole("button", { name: "Reçu", exact: true }).click();
  await expect(page.locator(".cx-document")).toContainText(
    "Mode de paiement : Virement / dépôt bancaire",
  );
});

test("returning to the window keeps a half-completed company form", async ({
  page,
}) => {
  const calls = await open(page, "/platform", {
    "GET /platform/launch/plan-catalog": [
      200,
      [{ id: "plan-1", key: "starter", name: "Starter", currency: "GNF" }],
    ],
  });
  await page
    .getByRole("button", { name: "Entreprises clientes", exact: true })
    .click();
  const name = page.getByLabel("Nom de l’entreprise", { exact: true });
  await name.fill("SYNTHETIC half typed");
  const profiles = () => calls.filter((c) => c.key === "GET /auth/me").length;
  const catalogs = () =>
    calls.filter((c) => c.key.endsWith("/plan-catalog")).length;
  const [profilesBefore, catalogsBefore] = [profiles(), catalogs()];
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect.poll(profiles).toBeGreaterThan(profilesBefore);
  await page.waitForTimeout(500);
  await expect(name).toHaveValue("SYNTHETIC half typed");
  expect(catalogs()).toBe(catalogsBefore);
});
