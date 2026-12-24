import { beforeAll, describe, expect, it } from 'vitest';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { apiUrl, call, createActor, createTenant, db, type Actor } from '../qa/harness';

let admin: Actor,
  finance: Actor,
  collector: Actor,
  customer: Actor,
  companyId: string,
  invoiceId: string,
  planId: string,
  subscriptionId: string,
  cashCompany: string,
  cashInvoice: string;
const password = `Synthetic-${randomBytes(18).toString('hex')}`;
const prefix = '/platform/launch';
const fixturePng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jS1sAAAAASUVORK5CYII=',
  'base64',
);
async function upload(actor: Actor, id: string, bytes = fixturePng, mime = 'image/png') {
  const res = await fetch(`${apiUrl()}/billing/payments/${id}/evidence`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${actor.accessToken}`,
      'x-organization-id': actor.orgId,
      'Content-Type': mime,
    },
    body: bytes,
  });
  return { status: res.status, body: await res.json() };
}
async function emailToken(email: string) {
  const base = process.env.MAILPIT_URL ?? 'http://127.0.0.1:8025';
  for (let i = 0; i < 30; i++) {
    const { messages = [] } = await (
      await fetch(`${base}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`)
    ).json();
    if (messages.length) {
      const message = await (await fetch(`${base}/api/v1/message/${messages[0].ID}`)).json();
      const token = message.Text.match(/accept-invite\?token=([A-Za-z0-9_-]+)/)?.[1];
      if (token) return token;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('Synthetic onboarding email not received');
}
async function company(label: string, draft = false) {
  const unique = randomUUID();
  const body = {
    requestId: unique,
    ...(draft ? { draft: true } : {}),
    name: `SYNTHETIC ${label}`,
    slug: `launch-${unique}`,
    administratorEmail: `launch.${unique}@synthetic.test`,
    planId,
    periodMonths: 1,
    industry: 'retail',
    language: 'fr',
    timezone: 'Africa/Conakry',
  };
  const result = await call(admin, 'POST', `${prefix}/companies`, body);
  expect(result.status, JSON.stringify(result.body)).toBe(201);
  return { result, body };
}
beforeAll(async () => {
  const ght = await createTenant('synthetic-ght-platform', []);
  admin = await createActor(ght, 'platform_super_admin', { alias: 'ght-admin' });
  finance = await createActor(ght, 'platform_finance', { alias: 'ght-finance' });
  collector = await createActor(ght, 'platform_collector', {
    alias: 'ght-collector',
    permissions: [
      'platform.collections.record',
      'platform.collections.view_own',
      'platform.billing.verify',
    ],
  });
});

describe('GHT controlled commercial launch', () => {
  it('configures official instructions without exposing the encryption key', async () => {
    const result = await call(admin, 'PUT', `${prefix}/settings`, {
      issuer: { company: 'SYNTHETIC GHT Billing', address: 'Synthetic address', color: '#07354a' },
      instructions: {
        orangeMoney: 'SYNTHETIC ONLY Orange Money reference instructions',
        bank: 'SYNTHETIC ONLY bank deposit instructions',
        cash: 'SYNTHETIC ONLY authorized collector instructions',
      },
      reason: 'Synthetic launch configuration',
    });
    expect(result.status).toBe(200);
    const settings = await call(admin, 'GET', `${prefix}/settings`);
    expect(settings.body.evidenceConfigured).toBe(true);
    expect(JSON.stringify(settings.body)).not.toContain(process.env.OPERIX_PAYMENT_EVIDENCE_KEY);
    expect((await call(finance, 'PUT', `${prefix}/settings`, {})).status).toBe(403);
  });
  it('creates a configurable Essential plan and no AI default grants', async () => {
    const result = await call(admin, 'POST', '/platform/plans', {
      key: `essential-${randomUUID()}`,
      name: 'SYNTHETIC Essential',
      currency: 'GNF',
      sixMonthPrice: 600,
      entitlements: { features: ['documents', 'sales'], maxUsers: 2, maxBranches: 1 },
    });
    expect(result.status, JSON.stringify(result.body)).toBe(201);
    planId = result.body.id;
    const presets = await call(admin, 'GET', '/platform/plan-presets');
    expect(presets.body.essential).toBeTruthy();
    expect(presets.body.enterprise.features.some((f: string) => f.startsWith('ai_'))).toBe(false);
  });
  it('restricts safe system diagnostics to GHT health administrators', async () => {
    const result = await call(admin, 'GET', '/admin/system/status');
    expect(result.status).toBe(200);
    expect(result.body.services.postgres).toBe('operational');
    expect(result.body.services.workers).toBe('notConfigured');
    expect(result.body.backend.releaseId).toBeNull();
    expect(result.body.warnings).toContain('missingMetadata');
    expect(result.body.journal.status).toBe('unknown');
    expect(result.body.history.items).toEqual([]);
    expect((await call(admin, 'GET', '/admin/system/status?page=-1')).status).toBe(400);
    expect((await call(finance, 'GET', '/admin/system/status')).status).toBe(403);
    const outside = await createTenant('synthetic-outside-system', []);
    const outsider = await createActor(outside, 'platform_super_admin', {
      alias: 'outside-system-admin',
    });
    expect((await call(outsider, 'GET', '/admin/system/status')).status).toBe(403);
    const owner = await createActor(outside, 'company_admin', { alias: 'outside-company-admin' });
    expect((await call(owner, 'GET', '/admin/system/status')).status).toBe(403);
    expect((await fetch(apiUrl() + '/admin/system/status')).status).toBe(401);
    const publicVersion = await (await fetch(apiUrl() + '/version')).json();
    expect(Object.keys(publicVersion)).toEqual(['version']);
    expect((await fetch(apiUrl() + '/ready')).status).toBe(200);
    const serialized = JSON.stringify(result.body);
    for (const secret of [
      process.env.DATABASE_URL,
      process.env.JWT_ACCESS_SECRET,
      process.env.OPERIX_PAYMENT_EVIDENCE_KEY,
    ].filter(Boolean))
      expect(serialized).not.toContain(secret);
  });
  it('registers a company and sends its administrator invitation exactly once on retry', async () => {
    const { result, body } = await company('Retail Launch');
    companyId = result.body.company.id;
    invoiceId = result.body.invoice.id;
    expect(result.body.invitationDelivered).toBe(true);
    expect((await call(admin, 'POST', `${prefix}/companies`, body)).body.company.id).toBe(
      companyId,
    );
    expect(await db().organization.count({ where: { slug: body.slug } })).toBe(1);
    expect((await call(null, 'POST', `${prefix}/companies`, body)).status).toBe(401);
    const token = await emailToken(body.administratorEmail);
    expect(
      (
        await call(null, 'POST', '/auth/invitations/accept', {
          token,
          firstName: 'Synthetic',
          lastName: 'Administrator',
          password,
        })
      ).status,
    ).toBe(201);
    const login = await call(null, 'POST', '/auth/login', {
      email: body.administratorEmail,
      password,
    });
    expect(login.status, JSON.stringify(login.body)).toBe(201);
    customer = {
      alias: 'customer-admin',
      roleKey: 'company_owner',
      email: body.administratorEmail,
      userId: login.body.user.id,
      orgId: companyId,
      branchIds: [],
      accessToken: login.body.accessToken,
      refreshToken: login.body.refreshToken,
      permissions: login.body.permissions,
    };
    subscriptionId = (
      await db().subscription.findFirstOrThrow({ where: { organizationId: companyId } })
    ).id;
    expect(
      (
        await call(customer, 'POST', '/records', {
          module: 'customers',
          type: 'company',
          name: 'Blocked before verified payment',
        })
      ).status,
    ).toBe(403);
    expect((await call(customer, 'GET', '/billing')).status).toBe(200);
    expect((await call(customer, 'GET', `${prefix}/companies`)).status).toBe(403);
  });
  it('accepts Orange Money evidence while read-only and preserves ciphertext privacy', async () => {
    const payment = await call(customer, 'POST', `/billing/invoices/${invoiceId}/payments`, {
      requestId: randomUUID(),
      method: 'ORANGE_MONEY',
      reference: `OM-${randomUUID()}`,
      amount: '40',
    });
    expect(payment.status, JSON.stringify(payment.body)).toBe(201);
    expect(payment.body.status).toBe('PENDING');
    expect(
      (
        await call(finance, 'POST', `${prefix}/payments/${payment.body.id}/decision`, {
          action: 'VERIFY',
          reason: 'Funds checked manually',
        })
      ).status,
    ).toBe(400);
    expect((await upload(customer, payment.body.id, Buffer.from('not a PNG file'))).status).toBe(
      400,
    );
    const evidence = await upload(customer, payment.body.id);
    expect(evidence.status).toBe(201);
    expect((await upload(customer, payment.body.id)).body.id).toBe(evidence.body.id);
    const stored = await db().subscriptionEvidence.findUniqueOrThrow({
      where: { id: evidence.body.id },
    });
    expect(Buffer.from(stored.ciphertext).equals(fixturePng)).toBe(false);
    const download = await fetch(`${apiUrl()}/billing/evidence/${stored.id}`, {
      headers: { Authorization: `Bearer ${customer.accessToken}`, 'x-organization-id': companyId },
    });
    expect(download.status).toBe(200);
    expect(download.headers.get('content-disposition')).toContain('attachment');
    expect(Buffer.from(await download.arrayBuffer())).toEqual(fixturePng);
    const verified = await call(finance, 'POST', `${prefix}/payments/${payment.body.id}/decision`, {
      action: 'VERIFY',
      reason: 'Orange Money funds independently confirmed',
    });
    expect(verified.status, JSON.stringify(verified.body)).toBe(201);
    expect(
      (await db().subscription.findUniqueOrThrow({ where: { id: subscriptionId } })).status,
    ).toBe('AWAITING_PAYMENT');
    expect(
      (await call(customer, 'GET', `/billing/payments/${payment.body.id}/receipt`)).body.total,
    ).toBe('40');
    expect((await upload(customer, payment.body.id)).status).toBe(400);
  });
  it('verifies bank funds concurrently once and activates only after the full verified amount', async () => {
    const request = {
      requestId: randomUUID(),
      method: 'BANK',
      reference: `BANK-${randomUUID()}`,
      amount: '60',
    };
    const submissions = await Promise.all(
      Array.from({ length: 3 }, () =>
        call(customer, 'POST', `/billing/invoices/${invoiceId}/payments`, request),
      ),
    );
    expect(submissions.map((r) => r.status)).toEqual([201, 201, 201]);
    expect(new Set(submissions.map((r) => r.body.id)).size).toBe(1);
    const id = submissions[0].body.id;
    await upload(customer, id);
    const verifications = await Promise.all(
      Array.from({ length: 3 }, () =>
        call(finance, 'POST', `${prefix}/payments/${id}/decision`, {
          action: 'VERIFY',
          reason: 'Bank funds independently confirmed',
        }),
      ),
    );
    expect(verifications.map((r) => r.status)).toEqual([201, 201, 201]);
    const subscription = await db().subscription.findUniqueOrThrow({
      where: { id: subscriptionId },
    });
    expect(subscription.status).toBe('ACTIVE');
    expect(subscription.endsAt).toBeTruthy();
    expect(
      await db().subscriptionHistory.count({
        where: { subscriptionId, action: 'VERIFIED_PAYMENT_ACTIVATION' },
      }),
    ).toBe(1);
    expect(
      (
        await call(admin, 'PATCH', `/platform/subscriptions/${subscriptionId}`, {
          action: 'ACTIVATE',
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await call(customer, 'POST', '/records', {
          module: 'customers',
          type: 'company',
          name: 'Synthetic active customer',
        })
      ).status,
    ).toBe(201);
    await expect(
      db().subscriptionPayment.update({ where: { id }, data: { amount: '50' } }),
    ).rejects.toThrow();
    await expect(db().subscriptionInvoice.delete({ where: { id: invoiceId } })).rejects.toThrow();
    expect(await db().payment.count()).toBe(0); // no customer-company operational funds were created
  });
  it('prevents cross-tenant billing/evidence access and duplicate provider references', async () => {
    const other = await createTenant('foreign-customer', []);
    const actor = await createActor(other, 'company_owner', { alias: 'foreign-admin' });
    const payment = await db().subscriptionPayment.findFirstOrThrow({
      where: { organizationId: companyId },
    });
    const evidence = await db().subscriptionEvidence.findFirstOrThrow({
      where: { paymentId: payment.id },
    });
    expect((await call(actor, 'GET', `/billing/invoices/${invoiceId}/document`)).status).toBe(404);
    expect(
      (
        await call(actor, 'POST', `/billing/invoices/${invoiceId}/payments`, {
          requestId: randomUUID(),
          method: 'BANK',
          reference: 'foreign',
          amount: '1',
        })
      ).status,
    ).toBe(404);
    const denied = await fetch(`${apiUrl()}/billing/evidence/${evidence.id}`, {
      headers: { Authorization: `Bearer ${actor.accessToken}`, 'x-organization-id': other.id },
    });
    expect(denied.status).toBe(404);
    const { result } = await company('Cash Launch');
    cashCompany = result.body.company.id;
    cashInvoice = result.body.invoice.id;
    const agentRegistration = await call(admin, 'PUT', `${prefix}/agents`, {
      userId: collector.userId,
      active: true,
    });
    expect(agentRegistration.status).toBe(200);
    expect(
      (
        await call(collector, 'POST', `${prefix}/collection-invoices/${cashInvoice}/payments`, {
          requestId: randomUUID(),
          method: 'BANK',
          reference: payment.reference,
          amount: '100',
        })
      ).status,
    ).toBe(403);
  });
  it('issues an immediate agent receipt but excludes unremitted cash from verified revenue', async () => {
    const payment = await call(
      collector,
      'POST',
      `${prefix}/collection-invoices/${cashInvoice}/payments`,
      { requestId: randomUUID(), method: 'CASH', reference: `CASH-${randomUUID()}`, amount: '100' },
    );
    expect(payment.status, JSON.stringify(payment.body)).toBe(201);
    expect(payment.body.collectionReceiptNumber).toMatch(/^GHT-CASH-/);
    const receipt = await call(
      collector,
      'GET',
      `${prefix}/collections/${payment.body.id}/receipt`,
    );
    expect(receipt.body.total).toBe('100');
    expect(receipt.body.method).toContain('awaiting');
    const report = await call(admin, 'GET', `${prefix}/revenue`);
    expect(report.body.cashAwaitingRemittance[0]._sum.amount).toBe('100');
    expect(
      (await db().subscription.findFirstOrThrow({ where: { organizationId: cashCompany } })).status,
    ).toBe('AWAITING_PAYMENT');
    expect(
      (
        await call(collector, 'POST', `${prefix}/payments/${payment.body.id}/decision`, {
          action: 'VERIFY',
          reason: 'Attempted own approval',
          remittanceReference: 'DEPOSIT-1',
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await call(finance, 'POST', `${prefix}/payments/${payment.body.id}/decision`, {
          action: 'VERIFY',
          reason: 'Missing remittance reference',
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await call(finance, 'POST', `${prefix}/payments/${payment.body.id}/decision`, {
          action: 'VERIFY',
          reason: 'Cash remittance independently confirmed',
          remittanceReference: 'SYNTHETIC-DEPOSIT-1',
        })
      ).status,
    ).toBe(201);
    expect(
      (await db().subscription.findFirstOrThrow({ where: { organizationId: cashCompany } })).status,
    ).toBe('ACTIVE');
    expect((await call(admin, 'GET', `${prefix}/revenue`)).body.cashAwaitingRemittance).toEqual([]);
  });
  it('activates/revokes individual features and applies the global release ceiling', async () => {
    expect((await call(customer, 'GET', '/inventory/items')).status).toBe(403);
    const override = await call(admin, 'POST', `${prefix}/companies/${companyId}/features`, {
      requestId: randomUUID(),
      feature: 'inventory',
      enabled: true,
      reason: 'Synthetic industry add-on agreement',
      startsAt: new Date(Date.now() - 1000).toISOString(),
      expiresAt: new Date(Date.now() + 86400000).toISOString(),
    });
    expect(override.status).toBe(201);
    expect((await call(customer, 'GET', '/inventory/items')).status).toBe(200);
    expect(
      (
        await call(admin, 'PUT', `${prefix}/features/inventory`, {
          enabled: false,
          reason: 'Synthetic global release suspension',
        })
      ).status,
    ).toBe(200);
    expect((await call(customer, 'GET', '/inventory/items')).status).toBe(403);
    await call(admin, 'PUT', `${prefix}/features/inventory`, {
      enabled: true,
      reason: 'Synthetic global release restored',
    });
    expect(
      (
        await call(admin, 'POST', `${prefix}/overrides/${override.body.id}/revoke`, {
          enabled: false,
          reason: 'Synthetic agreement revoked',
        })
      ).status,
    ).toBe(201);
    expect((await call(customer, 'GET', '/inventory/items')).status).toBe(403);
    expect(
      (await call(customer, 'POST', `${prefix}/companies/${companyId}/features`, {})).status,
    ).toBe(403);
  });
  it('stores future AI limits without exposing or activating an unfinished AI capability', async () => {
    const override = await call(admin, 'POST', `${prefix}/companies/${companyId}/features`, {
      requestId: randomUUID(),
      feature: 'ai_assistant',
      enabled: true,
      reason: 'Synthetic future-only capability configuration',
      startsAt: new Date(Date.now() - 1000).toISOString(),
      expiresAt: new Date(Date.now() + 86400000).toISOString(),
      configuration: {
        dailyCredits: 10,
        monthlyCredits: 100,
        employeeLimit: 1,
        model: 'future-model',
        monthlyBudget: '0',
        currency: 'GNF',
      },
    });
    expect(override.status).toBe(201);
    const result = await call(admin, 'GET', `${prefix}/companies/${companyId}/features`);
    expect(result.body.effective.features).not.toContain('ai_assistant');
    expect(result.body.readiness.ai_assistant).toMatchObject({
      implemented: false,
      tested: false,
      defaultEnabled: false,
    });
    expect(
      (
        await call(admin, 'PUT', `${prefix}/features/ai_assistant`, {
          enabled: true,
          reason: 'Must remain unavailable',
        })
      ).status,
    ).toBe(400);
    expect((await call(customer, 'GET', '/billing')).body.aiAvailable).toBe(false);
    expect((await call(customer, 'POST', '/ai/assistant', {})).status).toBe(404);
  });
  it('posts retail invoice stock atomically and never deducts twice on retry', async () => {
    await call(admin, 'POST', `${prefix}/companies/${companyId}/features`, {
      requestId: randomUUID(),
      feature: 'inventory',
      enabled: true,
      reason: 'Synthetic retail stock add-on',
      startsAt: new Date(Date.now() - 1000).toISOString(),
      expiresAt: new Date(Date.now() + 86400000).toISOString(),
    });
    const item = await call(customer, 'POST', '/inventory/items', {
      code: 'SYN-STOCK',
      name: 'Synthetic stock product',
      category: 'general',
      unit: 'piece',
      currency: 'GNF',
      cost: '20',
    });
    expect(item.status).toBe(201);
    expect(
      (
        await call(customer, 'POST', `/inventory/items/${item.body.id}/movements`, {
          type: 'INITIAL',
          quantity: '5',
          idempotencyKey: randomUUID(),
        })
      ).status,
    ).toBe(201);
    const buyer = await db().businessRecord.findFirstOrThrow({
      where: { organizationId: companyId, module: 'customers' },
    });
    const sale = {
      requestId: randomUUID(),
      customerId: buyer.id,
      currency: 'GNF',
      taxRate: '0',
      kind: 'invoice',
      items: [
        {
          inventoryItemId: item.body.id,
          description: 'Synthetic retail sale',
          unit: 'piece',
          quantity: '3',
          unitPrice: '50',
          discount: '0',
        },
      ],
    };
    const issued = await call(customer, 'POST', '/commercial/invoices', sale);
    expect(issued.status, JSON.stringify(issued.body)).toBe(201);
    expect((await call(customer, 'POST', '/commercial/invoices', sale)).body.id).toBe(
      issued.body.id,
    );
    expect(
      (
        await db().inventoryItem.findUniqueOrThrow({ where: { id: item.body.id } })
      ).quantity.toFixed(),
    ).toBe('2');
    expect(
      await db().inventoryMovement.count({ where: { itemId: item.body.id, type: 'SALE' } }),
    ).toBe(1);
    expect(
      (await call(customer, 'POST', '/commercial/invoices', { ...sale, requestId: randomUUID() }))
        .status,
    ).toBe(400);
    expect(await db().invoice.count({ where: { organizationId: companyId } })).toBe(1);
    expect(
      (
        await call(customer, 'POST', `/inventory/items/${item.body.id}/movements`, {
          type: 'SALE',
          quantity: '3',
          idempotencyKey: randomUUID(),
          referenceType: 'invoice',
          referenceId: issued.body.id,
        })
      ).status,
    ).toBe(400);
  });
  it('allows renewal submission after expiry while business writes remain blocked', async () => {
    await db().subscription.update({
      where: { id: subscriptionId },
      data: {
        status: 'EXPIRED',
        endsAt: new Date(Date.now() - 86400000),
        graceEndsAt: new Date(Date.now() - 1000),
      },
    });
    expect(
      (
        await call(customer, 'POST', '/records', {
          module: 'customers',
          type: 'company',
          name: 'Blocked expired write',
        })
      ).status,
    ).toBe(403);
    const quote = await call(admin, 'POST', `${prefix}/invoices`, {
      requestId: randomUUID(),
      organizationId: companyId,
      planId,
      periodMonths: 1,
      graceDays: 2,
      reason: 'Synthetic subscription renewal',
    });
    expect(quote.status).toBe(201);
    const duplicateReference = await db().subscriptionPayment.findFirstOrThrow({
      where: { organizationId: companyId, method: 'BANK', status: 'VERIFIED' },
    });
    expect(
      (
        await call(customer, 'POST', `/billing/invoices/${quote.body.id}/payments`, {
          requestId: randomUUID(),
          method: 'BANK',
          reference: duplicateReference.reference.toLowerCase(),
          amount: '1',
        })
      ).status,
    ).toBe(409);
    const request = {
      requestId: randomUUID(),
      method: 'BANK',
      reference: `RENEWAL-${randomUUID()}`,
      amount: '100',
    };
    const submitted = await call(
      customer,
      'POST',
      `/billing/invoices/${quote.body.id}/payments`,
      request,
    );
    expect(submitted.status).toBe(201);
    await upload(customer, submitted.body.id);
    expect(
      (
        await call(finance, 'POST', `${prefix}/payments/${submitted.body.id}/decision`, {
          action: 'VERIFY',
          reason: 'Renewal funds independently confirmed',
        })
      ).status,
    ).toBe(201);
    expect(
      (await db().subscription.findUniqueOrThrow({ where: { id: subscriptionId } })).status,
    ).toBe('ACTIVE');
    expect(
      await db().businessRecord.count({
        where: { organizationId: companyId, module: 'customers' },
      }),
    ).toBe(1);
  });
  it('shares only approved business invoice/receipt payloads with expiring, revocable links', async () => {
    const invoice = await db().invoice.findFirstOrThrow({ where: { organizationId: companyId } });
    const created = await call(customer, 'POST', '/commercial/shares', {
      kind: 'invoice',
      resourceId: invoice.id,
      visibility: 'LINK',
      expiresHours: 1,
    });
    expect(created.status).toBe(201);
    const token = new URLSearchParams(new URL(created.body.shareUrl).hash.split('?')[1]).get(
      'token',
    )!;
    const response = await fetch(`${apiUrl()}/commercial/shared-link`, {
      headers: { 'x-document-share-token': token },
    });
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toContain('no-store');
    const payload = await response.json();
    expect(payload.document.total).toBe('150');
    expect(payload.document.items[0]).not.toHaveProperty('inventoryItemId');
    expect(await db().documentShare.count({ where: { tokenHash: token } })).toBe(0);
    const row = await db().documentShare.findUniqueOrThrow({ where: { id: created.body.id } });
    await expect(
      db().documentShare.update({ where: { id: row.id }, data: { snapshot: {} } }),
    ).rejects.toThrow();
    const expiredToken = randomBytes(32).toString('base64url');
    await db().documentShare.create({
      data: {
        organizationId: companyId,
        kind: 'invoice',
        resourceId: invoice.id,
        visibility: 'LINK',
        snapshot: row.snapshot as never,
        createdBy: customer.userId,
        tokenHash: createHash('sha256').update(expiredToken).digest('hex'),
        createdAt: new Date(Date.now() - 7200000),
        expiresAt: new Date(Date.now() - 3600000),
      },
    });
    expect(
      (
        await fetch(`${apiUrl()}/commercial/shared-link`, {
          headers: { 'x-document-share-token': expiredToken },
        })
      ).status,
    ).toBe(404);
    const privateShare = await call(customer, 'POST', '/commercial/shares', {
      kind: 'invoice',
      resourceId: invoice.id,
      visibility: 'RECIPIENT',
      recipientUserId: customer.userId,
      expiresHours: 1,
    });
    expect(privateShare.status).toBe(201);
    const privateToken = new URLSearchParams(
      new URL(privateShare.body.shareUrl).hash.split('?')[1],
    ).get('token')!;
    expect(
      (
        await fetch(`${apiUrl()}/commercial/shared`, {
          headers: { 'x-document-share-token': privateToken },
        })
      ).status,
    ).toBe(401);
    expect(
      (
        await fetch(`${apiUrl()}/commercial/shared-link`, {
          headers: { 'x-document-share-token': privateToken },
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await fetch(`${apiUrl()}/commercial/shared`, {
          headers: {
            Authorization: `Bearer ${customer.accessToken}`,
            'x-organization-id': companyId,
            'x-document-share-token': privateToken,
          },
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await call(customer, 'POST', '/commercial/shares', {
          kind: 'subscription_invoice',
          resourceId: invoiceId,
          visibility: 'LINK',
          expiresHours: 1,
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await call(customer, 'POST', '/commercial/shares', {
          kind: 'invoice',
          resourceId: invoice.id,
          visibility: 'RECIPIENT',
          recipientUserId: finance.userId,
          expiresHours: 1,
        })
      ).status,
    ).toBe(400);
    const payment = await call(customer, 'POST', '/finance/payments', {
      customerId: invoice.customerId,
      number: `SYN-RECEIPT-${randomUUID()}`,
      currency: 'GNF',
      amount: '50',
      method: 'Cash',
      receivedAt: new Date().toISOString(),
      allocations: [{ invoiceId: invoice.id, amount: '50' }],
    });
    expect(payment.status).toBe(201);
    expect(
      (await call(customer, 'POST', `/finance/payments/${payment.body.id}/verify`, {})).status,
    ).toBe(201);
    const receipt = await call(customer, 'POST', '/commercial/shares', {
      kind: 'payment_receipt',
      resourceId: payment.body.id,
      visibility: 'LINK',
      expiresHours: 1,
    });
    expect(receipt.status).toBe(201);
    const receiptToken = new URLSearchParams(new URL(receipt.body.shareUrl).hash.split('?')[1]).get(
      'token',
    )!;
    const receiptResponse = await fetch(`${apiUrl()}/commercial/shared-link`, {
      headers: { 'x-document-share-token': receiptToken },
    });
    expect(receiptResponse.status).toBe(200);
    const receiptPayload = await receiptResponse.json();
    expect(receiptPayload.document.total).toBe('50');
    expect(receiptPayload.document).not.toHaveProperty('allocations');
    const statement = await call(
      customer,
      'GET',
      `/commercial/customers/${invoice.customerId}/statement?currency=GNF`,
    );
    expect(statement.status).toBe(200);
    expect(statement.body).toMatchObject({
      total: '150',
      paid: '50',
      outstanding: '100',
      collected: '50',
    });
    await db().subscription.update({ where: { id: subscriptionId }, data: { status: 'EXPIRED' } });
    expect(
      (await call(customer, 'POST', `/commercial/shares/${created.body.id}/revoke`, {})).status,
    ).toBe(201);
    expect(
      (
        await fetch(`${apiUrl()}/commercial/shared-link`, {
          headers: { 'x-document-share-token': token },
        })
      ).status,
    ).toBe(404);
    await db().subscription.update({ where: { id: subscriptionId }, data: { status: 'ACTIVE' } });
  });
  it('serializes competing partial approvals and extends a renewal exactly once', async () => {
    const before = await db().subscription.findUniqueOrThrow({ where: { id: subscriptionId } });
    const quote = await call(admin, 'POST', `${prefix}/invoices`, {
      requestId: randomUUID(),
      organizationId: companyId,
      planId,
      periodMonths: 1,
      graceDays: 0,
      reason: 'Synthetic concurrent renewal',
    });
    expect(quote.status).toBe(201);
    const ids = [];
    for (const method of ['BANK', 'ORANGE_MONEY']) {
      const p = await call(customer, 'POST', `/billing/invoices/${quote.body.id}/payments`, {
        requestId: randomUUID(),
        method,
        reference: `CONCURRENT-${randomUUID()}`,
        amount: '50',
      });
      expect(p.status).toBe(201);
      await upload(customer, p.body.id);
      ids.push(p.body.id);
    }
    const approvals = await Promise.all(
      ids.map((id) =>
        call(finance, 'POST', `${prefix}/payments/${id}/decision`, {
          action: 'VERIFY',
          reason: 'Independent concurrent funds check',
        }),
      ),
    );
    expect(approvals.map((r) => r.status)).toEqual([201, 201]);
    expect(
      (
        await db().subscription.findUniqueOrThrow({ where: { id: subscriptionId } })
      ).endsAt!.getTime(),
    ).toBeGreaterThan(before.endsAt!.getTime());
    expect(
      await db().subscriptionHistory.count({
        where: {
          subscriptionId,
          details: { path: ['invoiceId'], equals: quote.body.id },
          action: 'VERIFIED_PAYMENT_ACTIVATION',
        },
      }),
    ).toBe(1);
  });
});

describe('Guinea commercial policy and acquisition', () => {
  it('supports draft assignment before invoicing and audited expiry adjustment', async () => {
    const draft = await company('Draft commercial agreement', true);
    expect(draft.result.body.invoice).toBeNull();
    const subscription = await db().subscription.findFirstOrThrow({
      where: { organizationId: draft.result.body.company.id },
    });
    expect(subscription.status).toBe('DRAFT');
    const issued = await call(admin, 'POST', `${prefix}/invoices`, {
      requestId: randomUUID(),
      organizationId: subscription.organizationId,
      planId,
      periodMonths: 5,
      graceDays: 0,
      reason: 'Synthetic custom draft issuance',
    });
    expect(issued.status).toBe(201);
    expect(
      (await db().subscription.findUniqueOrThrow({ where: { id: subscription.id } })).status,
    ).toBe('AWAITING_PAYMENT');
    const adjustment = {
      requestId: randomUUID(),
      endsAt: new Date(Date.now() + 120 * 86400000).toISOString(),
      graceDays: 5,
      reason: 'Synthetic complimentary extension authorized by GHT',
    };
    expect(
      (
        await call(
          customer,
          'PUT',
          `${prefix}/commercial/companies/${companyId}/expiration`,
          adjustment,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await call(
          admin,
          'PUT',
          `${prefix}/commercial/companies/${companyId}/expiration`,
          adjustment,
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await call(
          admin,
          'PUT',
          `${prefix}/commercial/companies/${companyId}/expiration`,
          adjustment,
        )
      ).status,
    ).toBe(200);
    expect(
      await db().subscriptionHistory.count({
        where: {
          subscriptionId,
          action: 'EXPIRY_ADJUSTED',
          details: { path: ['requestId'], equals: adjustment.requestId },
        },
      }),
    ).toBe(1);
  });
  it('requires explicit GHT approval to publish configured prices and can disable them again', async () => {
    const policy = await call(admin, 'GET', `${prefix}/commercial/policy`);
    expect(policy.status).toBe(200);
    expect(
      (
        await call(customer, 'PUT', `${prefix}/commercial/policy`, {
          ...policy.body,
          publicPricingEnabled: true,
          reason: 'Synthetic unauthorized pricing publication',
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await call(admin, 'PUT', `${prefix}/commercial/policy`, {
          ...policy.body,
          publicPricingEnabled: true,
          reason: 'Synthetic explicit pricing publication',
        })
      ).status,
    ).toBe(200);
    expect(
      (await (await fetch(`${apiUrl()}/public/commercial/catalog`)).json()).publicPricingEnabled,
    ).toBe(true);
    await call(admin, 'PUT', `${prefix}/commercial/policy`, {
      ...policy.body,
      publicPricingEnabled: false,
      reason: 'Restore hidden public prices after synthetic test',
    });
  });
  it('keeps all internal prices and payment instructions out of public responses by default', async () => {
    const response = await fetch(`${apiUrl()}/public/commercial/catalog`);
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.publicPricingEnabled).toBe(false);
    expect(data.plans.map((p: { key: string }) => p.key)).toEqual([
      'starter',
      'professional',
      'business',
      'enterprise',
    ]);
    expect(JSON.stringify(data)).not.toMatch(
      /monthlyPrice|sixMonthPrice|620 24|instructions|25000|100000/,
    );
    expect((await call(customer, 'GET', `${prefix}/commercial/policy`)).status).toBe(403);
  });
  it('initializes private default plans without overwriting existing assignments', async () => {
    expect((await call(admin, 'POST', `${prefix}/commercial/initialize-plans`, {})).status).toBe(
      201,
    );
    const starter = await db().subscriptionPlan.findUniqueOrThrow({ where: { key: 'starter' } });
    expect(starter.sixMonthPrice.toFixed()).toBe('600000');
    const professional = await db().subscriptionPlan.findUniqueOrThrow({
      where: { key: 'professional' },
    });
    expect(professional.entitlements).toMatchObject({ maxUsers: 5, maxBranches: 1 });
    await db().subscriptionPlan.update({
      where: { id: starter.id },
      data: { sixMonthPrice: '660000' },
    });
    await call(admin, 'POST', `${prefix}/commercial/initialize-plans`, {});
    expect(
      (
        await db().subscriptionPlan.findUniqueOrThrow({ where: { id: starter.id } })
      ).sixMonthPrice.toFixed(),
    ).toBe('660000');
  });
  it('records qualified inquiries once and restricts lead stages to GHT', async () => {
    const body = {
      requestId: randomUUID(),
      kind: 'DEMO',
      company: 'SYNTHETIC Guinea inquiry',
      contact: 'Synthetic prospect',
      telephone: '+224 600 000 000',
      email: 'prospect@synthetic.test',
      industry: 'retail',
      companySize: 'SMALL',
      employees: 4,
      establishments: 1,
      plan: 'professional',
      functionalities: ['inventory'],
      message: 'Synthetic demo request',
      language: 'fr',
    };
    const submit = () =>
      fetch(`${apiUrl()}/public/commercial/inquiries`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    expect((await submit()).status).toBe(201);
    expect((await submit()).status).toBe(201);
    const list = await call(admin, 'GET', `${prefix}/commercial/leads`);
    expect(list.status).toBe(200);
    const lead = list.body.find((r: { name: string }) => r.name === body.company);
    expect(lead.data.stage).toBe('NEW');
    expect((await call(customer, 'GET', `${prefix}/commercial/leads`)).status).toBe(403);
    expect(
      (
        await call(admin, 'PUT', `${prefix}/commercial/leads/${lead.id}`, {
          stage: 'DEMO_SCHEDULED',
          reason: 'Synthetic commercial follow-up',
        })
      ).status,
    ).toBe(200);
    expect(
      await db().businessRecord.count({
        where: { organizationId: admin.orgId, module: 'leads', number: `WEB-${body.requestId}` },
      }),
    ).toBe(1);
  });
  it('uses exact quarterly agreement charges and pins entitlements across default plan edits', async () => {
    const quote = await call(admin, 'POST', `${prefix}/invoices`, {
      requestId: randomUUID(),
      organizationId: companyId,
      planId,
      periodMonths: 3,
      monthlyPrice: '100000',
      discountPercent: '10',
      discountAmount: '5000',
      extraUsers: 1,
      extraBranches: 1,
      additionalFeatures: ['inventory'],
      fees: [
        { description: 'Synthetic onboarding', amount: '10000', recurring: false },
        { description: 'Synthetic service', amount: '5000', recurring: true },
      ],
      promotion: 'Synthetic promotion',
      graceDays: 7,
      reason: 'Synthetic custom quarterly agreement',
    });
    expect(quote.status, JSON.stringify(quote.body)).toBe(201);
    expect(quote.body.amount).toBe('760000');
    const p = await call(customer, 'POST', `/billing/invoices/${quote.body.id}/payments`, {
      requestId: randomUUID(),
      method: 'BANK',
      reference: `GUINEA-${randomUUID()}`,
      amount: '760000',
    });
    expect(p.status).toBe(201);
    await upload(customer, p.body.id);
    expect(
      (
        await call(finance, 'POST', `${prefix}/payments/${p.body.id}/decision`, {
          action: 'VERIFY',
          reason: 'Synthetic actual funds independently verified',
        })
      ).status,
    ).toBe(201);
    await db().subscriptionPlan.update({
      where: { id: planId },
      data: {
        sixMonthPrice: '60000',
        entitlements: { features: ['documents'], maxUsers: 1, maxBranches: 1 },
      },
    });
    const overview = await call(customer, 'GET', '/billing');
    expect(overview.status).toBe(200);
    expect(overview.body.entitlements).toMatchObject({ maxUsers: 3, maxBranches: 2 });
    expect(overview.body.subscription.agreement.monthlyPrice).toBe('100000');
    expect(overview.body.entitlements.features).toContain('inventory');
    expect(overview.body.usage.users).toBeGreaterThan(0);
    const renewal = await call(admin, 'POST', `${prefix}/invoices`, {
      requestId: randomUUID(),
      organizationId: companyId,
      planId,
      periodMonths: 1,
      graceDays: 7,
      reason: 'Synthetic preserved agreement renewal',
    });
    expect(renewal.status).toBe(201);
    expect(renewal.body.snapshot.agreement.monthlyPrice).toBe('100000');
    expect(renewal.body.amount).toBe('247000');
  });
  it('delivers deduplicated in-app expiry notices with private per-user preferences', async () => {
    await db().subscription.update({
      where: { id: subscriptionId },
      data: {
        endsAt: new Date(Date.now() + 5 * 86400000),
        graceEndsAt: new Date(Date.now() + 12 * 86400000),
      },
    });
    expect((await call(admin, 'POST', `${prefix}/commercial/reminders/run`, {})).status).toBe(201);
    await call(admin, 'POST', `${prefix}/commercial/reminders/run`, {});
    const notices = await call(customer, 'GET', '/billing/notifications');
    expect(notices.status).toBe(200);
    expect(
      notices.body.notifications.some((n: { name: string }) => n.name === 'SUBSCRIPTION_EXPIRING'),
    ).toBe(true);
    expect(new Set(notices.body.notifications.map((n: { id: string }) => n.id)).size).toBe(
      notices.body.notifications.length,
    );
    expect(
      (await call(customer, 'PUT', '/billing/notifications/preferences', { emailEnabled: false }))
        .status,
    ).toBe(200);
    expect((await call(customer, 'GET', '/billing/notifications')).body.emailEnabled).toBe(false);
  });
  it('requires email opt-in and records actual local provider acceptance', async () => {
    const policy = (await call(admin, 'GET', `${prefix}/commercial/policy`)).body;
    await call(admin, 'PUT', `${prefix}/commercial/policy`, {
      ...policy,
      emailEnabled: true,
      reason: 'Synthetic local email provider test',
    });
    await call(customer, 'PUT', '/billing/notifications/preferences', { emailEnabled: true });
    const run = await call(admin, 'POST', `${prefix}/commercial/reminders/run`, {});
    expect(run.status).toBe(201);
    expect(run.body.sent).toBeGreaterThan(0);
    expect(
      await db().businessRecord.count({
        where: {
          organizationId: companyId,
          module: 'notifications',
          type: 'subscription-notice',
          AND: [
            { data: { path: ['recipientUserId'], equals: customer.userId } },
            { data: { path: ['emailState'], equals: 'SENT' } },
          ],
        },
      }),
    ).toBeGreaterThan(0);
    await call(customer, 'PUT', '/billing/notifications/preferences', { emailEnabled: false });
    await call(admin, 'PUT', `${prefix}/commercial/policy`, {
      ...policy,
      emailEnabled: false,
      reason: 'Restore disabled mail policy after synthetic test',
    });
  });
  it('verifies upgrades and downgrades, preserves over-limit users and enforces new capacity', async () => {
    expect(
      (
        await call(
          admin,
          'POST',
          `${prefix}/commercial/companies/${companyId}/invoices/${invoiceId}/void`,
          { requestId: randomUUID(), reason: 'Synthetic attempt to void a paid invoice' },
        )
      ).status,
    ).toBe(400);
    const open = await db().subscriptionInvoice.findFirstOrThrow({
      where: { organizationId: companyId, status: 'OPEN' },
    });
    expect(
      (
        await call(
          admin,
          'POST',
          `${prefix}/commercial/companies/${companyId}/invoices/${open.id}/void`,
          { requestId: randomUUID(), reason: 'Replace unpaid offer with approved upgrade' },
        )
      ).status,
    ).toBe(201);
    async function activatePlan(key: string, monthlyPrice: string) {
      const plan = await db().subscriptionPlan.findUniqueOrThrow({ where: { key } });
      const quote = await call(admin, 'POST', `${prefix}/invoices`, {
        requestId: randomUUID(),
        organizationId: companyId,
        planId: plan.id,
        periodMonths: 1,
        monthlyPrice,
        graceDays: 0,
        reason: 'Synthetic approved plan change',
      });
      expect(quote.status, JSON.stringify(quote.body)).toBe(201);
      const payment = await call(customer, 'POST', `/billing/invoices/${quote.body.id}/payments`, {
        requestId: randomUUID(),
        method: 'BANK',
        reference: `CHANGE-${randomUUID()}`,
        amount: quote.body.amount,
      });
      expect(payment.status).toBe(201);
      await upload(customer, payment.body.id);
      expect(
        (
          await call(finance, 'POST', `${prefix}/payments/${payment.body.id}/decision`, {
            action: 'VERIFY',
            reason: 'Synthetic independent plan-change funds verification',
          })
        ).status,
      ).toBe(201);
    }
    await activatePlan('professional', '200');
    const source = await db().organizationUser.findUniqueOrThrow({
      where: { organizationId_userId: { organizationId: companyId, userId: customer.userId } },
      include: { user: true },
    });
    for (let i = 0; i < 2; i++) {
      const user = await db().user.create({
        data: {
          email: `capacity.${randomUUID()}@synthetic.test`,
          firstName: 'Synthetic',
          lastName: 'Capacity',
          passwordHash: source.user.passwordHash,
        },
      });
      await db().organizationUser.create({
        data: { organizationId: companyId, userId: user.id, roleId: source.roleId },
      });
    }
    const before = await db().organizationUser.count({
      where: { organizationId: companyId, status: 'ACTIVE' },
    });
    await activatePlan('starter', '100');
    expect(
      await db().organizationUser.count({ where: { organizationId: companyId, status: 'ACTIVE' } }),
    ).toBe(before);
    const overview = await call(customer, 'GET', '/billing');
    expect(overview.body.entitlements.maxUsers).toBe(2);
    expect(overview.body.usage.users).toBeGreaterThan(2);
    // A separately authorized dated add-on survives a plan downgrade until GHT revokes it.
    expect((await call(customer, 'GET', '/inventory/items')).status).toBe(200);
    const overrides = await db().companyFeatureOverride.findMany({
      where: { organizationId: companyId, feature: 'inventory', revokedAt: null },
    });
    for (const override of overrides)
      expect(
        (
          await call(admin, 'POST', `${prefix}/overrides/${override.id}/revoke`, {
            enabled: false,
            reason: 'Synthetic add-on revoked after downgrade',
          })
        ).status,
      ).toBe(201);
    expect((await call(customer, 'GET', '/inventory/items')).status).toBe(403);
    const role = await db().role.create({
      data: {
        organizationId: companyId,
        name: `Quota candidate ${randomUUID()}`,
        permissions: [],
        dataScope: 'self',
      },
    });
    const invitation = await call(customer, 'POST', '/organization/invitations', {
      email: `overquota.${randomUUID()}@synthetic.test`,
      roleId: role.id,
      branchIds: [],
    });
    expect(invitation.status, JSON.stringify(invitation.body)).toBe(403);
    expect(invitation.body.error.message).toMatch(/users limit/);
    if (!(await db().branch.count({ where: { organizationId: companyId, isActive: true } })))
      expect(
        (
          await call(customer, 'POST', '/organization/branches', {
            name: 'Synthetic establishment',
            code: 'SYNTH',
            country: 'GN',
            currency: 'GNF',
            timezone: 'Africa/Conakry',
          })
        ).status,
      ).toBe(201);
    const branch = await call(customer, 'POST', '/organization/branches', {
      name: 'Synthetic over quota',
      code: 'EXTRA',
      country: 'GN',
      currency: 'GNF',
      timezone: 'Africa/Conakry',
    });
    expect(branch.status).toBe(403);
    expect(branch.body.error.message).toMatch(/branches limit/);
  });
  it('keeps historical foreign-currency balances separate from the current GNF agreement', async () => {
    const legacyPlan = await db().subscriptionPlan.create({
      data: {
        key: `legacy-usd-${randomUUID()}`,
        name: 'SYNTHETIC retained legacy plan',
        currency: 'USD',
        sixMonthPrice: '300',
        entitlements: { features: ['documents', 'sales'], maxUsers: 2, maxBranches: 1 },
      },
    });
    const legacy = await db().subscription.create({
      data: {
        organizationId: companyId,
        planId: legacyPlan.id,
        periodMonths: 1,
        status: 'EXPIRED',
        basePrice: '50',
        effectivePrice: '50',
        currency: 'USD',
        createdAt: new Date('2000-01-01T00:00:00Z'),
        startsAt: new Date('2000-01-01T00:00:00Z'),
        endsAt: new Date('2000-02-01T00:00:00Z'),
      },
    });
    await db().subscriptionInvoice.create({
      data: {
        organizationId: companyId,
        subscriptionId: legacy.id,
        planId: legacyPlan.id,
        requestId: randomUUID(),
        requestHash: 'synthetic-historical-fixture',
        number: `SYNTHETIC-LEGACY-${randomUUID()}`,
        periodMonths: 1,
        amount: '50',
        currency: 'USD',
        snapshot: { kind: 'invoice', currency: 'USD', total: '50' },
      },
    });
    const current = await db().subscription.findUniqueOrThrow({ where: { id: subscriptionId } });
    const quote = await call(admin, 'POST', `${prefix}/invoices`, {
      requestId: randomUUID(),
      organizationId: companyId,
      planId: current.planId,
      periodMonths: 1,
      graceDays: 0,
      reason: 'Synthetic current GNF renewal alongside retained USD history',
    });
    expect(quote.status).toBe(201);
    const overview = await call(customer, 'GET', '/billing');
    expect(overview.status).toBe(200);
    expect(overview.body.outstandingByCurrency).toEqual([
      { currency: 'GNF', amount: '100' },
      { currency: 'USD', amount: '50' },
    ]);
    expect(overview.body.outstanding).toBe('100');
  });
});

describe('every sold plan delivers what its card promises', () => {
  const cards = [
    { preset: 'starter', branches: 1, stock: false, projects: false },
    { preset: 'professional', branches: 1, stock: true, projects: false },
    { preset: 'business', branches: 3, stock: true, projects: true },
    { preset: 'enterprise', branches: null, stock: true, projects: true },
  ];
  const branch = (code: string) => ({
    name: `Site ${code}`,
    code,
    country: 'GN',
    currency: 'GNF',
    timezone: 'Africa/Conakry',
  });

  let foreignReceipt: string | undefined;

  /** Accepts an invitation and signs in, as a real customer employee would. */
  async function join(email: string, token: string, orgId: string, roleKey: string) {
    const accepted = await call(null, 'POST', '/auth/invitations/accept', {
      token,
      firstName: 'Synthetic',
      lastName: roleKey,
      password,
    });
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(201);
    const login = await call(null, 'POST', '/auth/login', { email, password });
    expect(login.status, JSON.stringify(login.body)).toBe(201);
    return {
      alias: roleKey,
      roleKey,
      email,
      userId: login.body.user.id,
      orgId,
      branchIds: [],
      accessToken: login.body.accessToken,
      refreshToken: login.body.refreshToken,
      permissions: login.body.permissions,
    } as Actor;
  }

  /** Onboards a company on a preset, pays its invoice and returns its owner. */
  async function subscribe(preset: string) {
    const presets = await call(admin, 'GET', '/platform/plan-presets');
    const plan = await call(admin, 'POST', '/platform/plans', {
      key: `${preset}-${randomUUID()}`,
      name: `SYNTHETIC ${preset}`,
      currency: 'GNF',
      sixMonthPrice: 600,
      entitlements: presets.body[preset],
    });
    expect(plan.status, JSON.stringify(plan.body)).toBe(201);
    planId = plan.body.id;
    const { result, body } = await company(`Plan ${preset}`);
    const orgId = result.body.company.id;
    const owner = await join(
      body.administratorEmail,
      await emailToken(body.administratorEmail),
      orgId,
      'company_owner',
    );
    const invoice = await db().subscriptionInvoice.findUniqueOrThrow({
      where: { id: result.body.invoice.id },
    });
    const payment = await call(owner, 'POST', `/billing/invoices/${invoice.id}/payments`, {
      requestId: randomUUID(),
      method: 'BANK',
      reference: `PLAN-${randomUUID()}`,
      amount: invoice.amount.toString(),
    });
    expect(payment.status, JSON.stringify(payment.body)).toBe(201);
    expect((await upload(owner, payment.body.id)).status).toBe(201);
    const verified = await call(finance, 'POST', `${prefix}/payments/${payment.body.id}/decision`, {
      action: 'VERIFY',
      reason: 'Synthetic plan payment confirmed',
    });
    expect(verified.status, JSON.stringify(verified.body)).toBe(201);
    return owner;
  }

  it.each(cards)('$preset', async ({ preset, branches, stock, projects }) => {
    const owner = await subscribe(preset);
    const ok = async (actor: Actor, method: string, path: string, body?: unknown) => {
      const result = await call(actor, method, path, body);
      expect(result.status, `${method} ${path} ${JSON.stringify(result.body)}`).toBeLessThan(300);
      return result.body;
    };

    // Establishments, up to the number on the card.
    const sites: string[] = [];
    for (let i = 1; i <= (branches ?? 5); i++)
      sites.push((await ok(owner, 'POST', '/organization/branches', branch(`SITE-${i}`))).id);
    const extra = await call(owner, 'POST', '/organization/branches', branch('EXTRA'));
    expect(extra.status).toBe(branches === null ? 201 : 403);
    const organization = await ok(owner, 'GET', '/organization');
    expect(organization.limits.branches).toBe(branches);
    if (branches === null)
      expect((await call(owner, 'POST', '/organization/branches', branch('EXTRA'))).status).toBe(
        409,
      );

    // Customers, quotation, invoice, manual payment and receipt.
    const customerRecord = await ok(owner, 'POST', '/records', {
      module: 'customers',
      type: 'company',
      name: `Client ${preset}`,
      branchId: sites[0],
      data: { phone: '622 12 34 56' },
    });
    await ok(owner, 'POST', '/quotations', {
      customerId: customerRecord.id,
      branchId: sites[0],
      title: 'Synthetic quotation',
      currency: 'GNF',
      taxRate: '18',
      items: [{ description: 'Service', quantity: '1', unitPrice: '1000' }],
    });
    const sale = await ok(owner, 'POST', '/commercial/invoices', {
      requestId: randomUUID(),
      customerId: customerRecord.id,
      branchId: sites[0],
      currency: 'GNF',
      taxRate: '0',
      kind: 'invoice',
      items: [{ description: 'Service', unit: 'piece', quantity: '1', unitPrice: '1000' }],
    });
    await ok(owner, 'GET', `/commercial/invoices/${sale.id}/document`);
    const funds = await ok(owner, 'POST', '/finance/payments', {
      customerId: customerRecord.id,
      branchId: sites[0],
      number: `PAY-${randomUUID()}`,
      amount: '1000',
      currency: 'GNF',
      method: 'cash',
      receivedAt: new Date().toISOString(),
      allocations: [{ invoiceId: sale.id, amount: '1000' }],
    });
    await ok(owner, 'POST', `/finance/payments/${funds.id}/verify`);
    await ok(owner, 'GET', `/finance/payments/${funds.id}/receipt`);
    expect((await ok(owner, 'GET', `/finance/invoices/${sale.id}`)).status).toBe('PAID');
    await ok(owner, 'GET', `/commercial/customers/${customerRecord.id}/statement?currency=GNF`);

    // Staff find a customer by name, telephone or receipt number.
    const find = async (actor: Actor, search: string) =>
      (await ok(actor, 'GET', `/records/customers?search=${encodeURIComponent(search)}`)).data.map(
        (row: { id: string }) => row.id,
      );
    const receipt = await ok(owner, 'GET', `/finance/payments/${funds.id}/receipt`);
    const unpaid = await ok(owner, 'POST', '/records', {
      module: 'customers',
      type: 'company',
      name: 'Somebody else',
      branchId: sites[0],
      data: { phone: '+224 664 00 00 00' },
    });
    for (const term of [
      `client ${preset}`,
      '622 12 34 56',
      '622123456',
      '+224622123456',
      '00224 622-12-34-56',
      receipt.number,
      receipt.number.slice(-8).toLowerCase(),
    ])
      expect(await find(owner, term), term).toEqual([customerRecord.id]);
    expect(await find(owner, '664000000')).toEqual([unpaid.id]);
    expect(await find(owner, 'RCT-PAY-0000')).toEqual([]);
    // Another company's receipt is never found.
    if (foreignReceipt) expect(await find(owner, foreignReceipt)).toEqual([]);
    foreignReceipt = receipt.number;
    await ok(owner, 'GET', '/commercial/stationery?kind=invoice&language=fr&format=A4');

    // Products, stock and movements.
    const product = {
      code: 'P1',
      name: 'Product',
      category: 'general',
      unit: 'piece',
      currency: 'GNF',
      branchId: sites[0],
    };
    const item = await call(owner, 'POST', '/inventory/items', product);
    expect(item.status).toBe(stock ? 201 : 403);
    if (stock) {
      await ok(owner, 'POST', `/inventory/items/${item.body.id}/movements`, {
        type: 'INITIAL',
        quantity: '5',
        idempotencyKey: randomUUID(),
      });
      expect(await ok(owner, 'GET', `/inventory/items/${item.body.id}/movements`)).toHaveLength(1);
    }

    // Projects and tasks.
    const project = await call(owner, 'POST', '/records', {
      module: 'projects',
      type: 'project',
      name: 'Project',
      data: { customerId: customerRecord.id },
      branchId: sites[0],
    });
    expect(project.status, JSON.stringify(project.body)).toBe(projects ? 201 : 403);
    if (projects)
      await ok(owner, 'POST', '/records', {
        module: 'tasks',
        type: 'task',
        name: 'Task',
        data: { projectId: project.body.id },
        branchId: sites[0],
      });

    // Ready-made roles, limited to what the plan can use.
    const roles = (await ok(owner, 'GET', '/organization/assignable-roles')) as {
      id: string;
      key: string;
    }[];
    expect(roles.map((role) => role.key).sort()).toEqual(
      [
        'accountant',
        'auditor',
        'company_admin',
        'company_owner',
        'sales_manager',
        'sales_representative',
        ...(stock ? ['inventory_manager'] : []),
        ...(projects ? ['employee', 'project_manager'] : []),
        ...(branches === 1 ? [] : ['branch_manager']),
      ].sort(),
    );
    const invite = async (key: string) => {
      const email = `${key}.${randomUUID()}@synthetic.test`;
      const result = await call(owner, 'POST', '/organization/invitations', {
        email,
        roleId: roles.find((role) => role.key === key)!.id,
        branchIds: [sites[0]],
      });
      return { email, result };
    };
    const staffKey = stock ? 'inventory_manager' : 'accountant';
    const { email, result } = await invite(staffKey);
    expect(result.status, JSON.stringify(result.body)).toBe(201);
    const staff = await join(email, await emailToken(email), owner.orgId, staffKey);
    expect((await call(staff, 'GET', '/inventory/items')).status).toBe(stock ? 200 : 403);
    expect((await call(staff, 'GET', '/finance/invoices')).status).toBe(stock ? 403 : 200);
    expect((await call(staff, 'POST', '/organization/branches', branch('NOPE'))).status).toBe(403);
    expect((await call(staff, 'GET', '/organization/users')).status).toBe(403);
    // Starter includes two users: the owner and one colleague.
    expect((await invite('sales_manager')).result.status).toBe(preset === 'starter' ? 403 : 201);
  });
});

it('gives companies onboarded earlier the missing staff roles without changing existing ones', async () => {
  const organizationId = companyId;
  await db().role.deleteMany({
    where: { organizationId, systemKey: { not: 'company_owner' } },
  });
  const ownerRole = await db().role.findFirstOrThrow({ where: { organizationId } });
  const custom = await db().role.create({
    data: { organizationId, name: 'Accountant', permissions: ['customers.view'] },
  });
  const unmanaged = await createTenant('unmanaged-pilot', []);
  const { CompanyRoles } = await import('../../src/platform/company-roles');
  const roles = new CompanyRoles(db() as never);
  await roles.backfill();
  await roles.backfill();
  const after = await db().role.findMany({ where: { organizationId } });
  expect(after.filter((role) => role.systemKey === 'company_admin')).toHaveLength(1);
  expect(after.filter((role) => role.systemKey === 'inventory_manager')).toHaveLength(1);
  // A company's own role of the same name is kept as it is.
  expect(after.find((role) => role.id === custom.id)).toMatchObject(custom);
  expect(after.find((role) => role.id === ownerRole.id)).toMatchObject(ownerRole);
  expect(await db().role.count({ where: { organizationId: unmanaged.id } })).toBe(0);
});
