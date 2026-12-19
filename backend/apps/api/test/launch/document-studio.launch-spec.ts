import { beforeAll, describe, expect, it } from 'vitest';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import {
  apiUrl,
  buildWorld,
  call,
  createActor,
  createTenant,
  db,
  paymentBody,
  type Actor,
  type Tenant,
  type World,
} from '../qa/harness';

/** Document Studio over HTTP and PostgreSQL. Every value is synthetic. */
let w: World;
const root = '/document-studio';

// ---------------------------------------------------------------- fixtures
function crc(bytes: Buffer) {
  let c = ~0;
  for (const b of bytes) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return ~c >>> 0;
}
function chunk(type: string, data: Buffer) {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const length = Buffer.alloc(4),
    sum = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  sum.writeUInt32BE(crc(body));
  return Buffer.concat([length, body, sum]);
}
/** A plain RGBA square; `extra` inserts a chunk after the header, `claimed` lies about the size. */
function png(size: number, rgba: number[], extra?: Buffer, claimed = size) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(claimed, 0);
  header.writeUInt32BE(claimed, 4);
  header.set([8, 6, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array(size).fill(rgba).flat())]);
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', header),
    ...(extra ? [extra] : []),
    chunk('IDAT', deflateSync(Buffer.concat(Array(size).fill(row)))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
async function raw(actor: Actor | null, method: string, path: string, body?: Buffer, type = '') {
  const res = await fetch(apiUrl() + path, {
    method,
    headers: {
      ...(actor
        ? { authorization: `Bearer ${actor.accessToken}`, 'x-organization-id': actor.orgId }
        : {}),
      ...(body ? { 'content-type': type } : {}),
    },
    body: body as BodyInit | undefined,
  });
  return { status: res.status, headers: res.headers, bytes: Buffer.from(await res.arrayBuffer()) };
}
async function ok<T = any>(actor: Actor, method: string, path: string, body?: unknown): Promise<T> {
  const res = await call(actor, method, path, body);
  expect([200, 201], `${method} ${path}: ${JSON.stringify(res.body)}`).toContain(res.status);
  return res.body;
}
const status = async (actor: Actor | null, method: string, path: string, body?: unknown) =>
  (await call(actor, method, path, body)).status;
async function asset(actor: Actor, type: string, extra: Record<string, unknown> = {}) {
  const row = await ok(actor, 'POST', `${root}/assets`, {
    type,
    name: `Synthetic ${type}`,
    ...extra,
  });
  const path = `${root}/assets/${row.id}/image`;
  const image = png(8, [10, 60, 160, 200]);
  expect((await raw(actor, 'POST', path, image, 'image/png')).status).toBe(201);
  return row.id as string;
}
const grant = (id: string, ...actors: Actor[]) =>
  ok(w.a.owner, 'PUT', `${root}/assets/${id}/grants`, { userIds: actors.map((a) => a.userId) });
const sale = (customerId: string, branchId: string, unitPrice = '1000000') => ({
  requestId: randomUUID(),
  customerId,
  branchId,
  currency: 'GNF',
  taxRate: '0',
  kind: 'invoice',
  items: [{ description: 'Synthetic service', unit: 'u', quantity: '1', unitPrice }],
});
const invoice = (branchId = w.HQ, customerId = w.r.customerA) =>
  ok(w.a.owner, 'POST', '/commercial/invoices', sale(customerId, branchId));
const atlasInvoice = () =>
  ok(w.a.atlasAdmin, 'POST', '/commercial/invoices', sale(w.r.atlasCustomer, w.AT, '5'));
async function pay(invoiceId: string, amount: string) {
  const payment = await ok(
    w.a.owner,
    'POST',
    '/finance/payments',
    paymentBody(w.r.customerA, w.HQ, amount, [{ invoiceId, amount }], 'GNF'),
  );
  await ok(w.a.owner, 'POST', `/finance/payments/${payment.id}/verify`);
  return payment.id as string;
}
const draft = (kind: string, sourceId: string, extra: Record<string, unknown> = {}) => ({
  requestId: randomUUID(),
  kind,
  sourceId,
  ...extra,
});
const issue = (actor: Actor, body: object) => call(actor, 'POST', `${root}/documents`, body);
async function issued(actor: Actor, body: object) {
  const res = await issue(actor, body);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body;
}
type Ops = { k: string; v?: string; src?: string; ops?: Ops }[];
const flat = (ops: Ops): Ops => ops.flatMap((o) => (o.ops ? flat(o.ops) : [o]));
const operations = (doc: { pages: { ops: Ops }[] }) => doc.pages.flatMap((p) => flat(p.ops));
/** Printed text without spaces, so that line breaks and digit grouping do not matter. */
const printed = (doc: { pages: { ops: Ops }[] }) =>
  operations(doc)
    .map((o) => o.v ?? '')
    .join('')
    .replace(/\s/g, '');
/** Full content of every financial and stock table of the company. */
async function ledger() {
  const where = { organizationId: w.ght.id };
  const orderBy = { id: 'asc' as const };
  return JSON.stringify([
    await db().invoice.findMany({ where, orderBy }),
    await db().payment.findMany({ where, orderBy }),
    await db().paymentAllocation.findMany({ where, orderBy }),
    await db().inventoryMovement.count({ where }),
    await db().businessRecord.findMany({ where, orderBy }),
  ]);
}
async function saveBrand(actor: Actor, change: object, branchId?: string) {
  const all = await ok(actor, 'GET', `${root}/brand`);
  const current = branchId
    ? (all.establishments.find((e: any) => e.branchId === branchId) ?? {
        version: 0,
        brand: all.company.brand,
      })
    : all.company;
  return call(actor, 'PUT', `${root}/brand`, {
    ...(branchId ? { branchId } : {}),
    version: current.version,
    data: { ...current.brand, ...change },
  });
}
async function subscribe(organizationId: string, key: string) {
  const plan = await db().subscriptionPlan.upsert({
    where: { key },
    update: {},
    create: {
      key,
      name: `Synthetic ${key}`,
      sixMonthPrice: '1',
      entitlements: {
        features: ['documents', 'sales', 'inventory', 'projects', 'reporting'],
        maxUsers: null,
        maxBranches: null,
      },
    },
  });
  await db().subscription.deleteMany({ where: { organizationId } });
  await db().subscription.create({
    data: {
      organizationId,
      planId: plan.id,
      periodMonths: 6,
      status: 'ACTIVE',
      basePrice: '1',
      effectivePrice: '1',
      currency: 'USD',
      startsAt: new Date(Date.now() - 86_400_000),
      endsAt: new Date(Date.now() + 86_400_000 * 30),
    },
  });
}

beforeAll(async () => {
  w = await buildWorld();
});

describe('Document Studio: company identity', () => {
  it('saves one shared identity, keeps the existing screens in step and detects conflicts', async () => {
    const logo = await asset(w.a.owner, 'LOGO');
    const saved = await saveBrand(w.a.owner, {
      commercialName: 'Synthetic Trading',
      nameAr: 'شركة تجريبية',
      primaryColor: '#123456',
      phones: ['+224 600 00 00 00'],
      logoAssetId: logo,
    });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    const row = await db().brandProfile.findFirstOrThrow({
      where: { organizationId: w.ght.id, branchId: null },
    });
    expect(row).toMatchObject({ version: 1, updatedBy: w.a.owner.userId });
    const config = await ok(w.a.owner, 'GET', '/commercial/configuration');
    expect(config.brandManaged).toBe(true);
    expect(config.business.branding).toMatchObject({ color: '#123456' });
    expect(config.business.branding.logo).toMatch(/^data:image\/png;base64,/);
    expect(
      await status(w.a.owner, 'PUT', '/commercial/configuration', {
        ...config.business,
        branding: { ...config.business.branding, color: '#000000' },
      }),
    ).toBe(409);
    const stale = { version: 0, data: saved.body.brand };
    expect(await status(w.a.owner, 'PUT', `${root}/brand`, stale)).toBe(409);
  });
  it('refuses invalid colors, unknown fields and disguised text', async () => {
    expect((await saveBrand(w.a.owner, { primaryColor: 'red;}' })).status).toBe(400);
    expect((await saveBrand(w.a.owner, { html: '<script>' })).status).toBe(400);
    const reversed = `a${String.fromCharCode(0x202e)}b`;
    expect((await saveBrand(w.a.owner, { legalName: reversed })).status).toBe(400);
  });
  it('only lets authorized people change it', async () => {
    const { company } = await ok(w.a.owner, 'GET', `${root}/brand`);
    const body = { version: company.version, data: company.brand };
    for (const actor of [w.a.sales, w.a.branchManager, w.a.accountant, w.a.employee])
      expect(await status(actor, 'PUT', `${root}/brand`, body), actor.alias).toBe(403);
    expect(await status(null, 'GET', `${root}/brand`)).toBe(401);
  });
});

describe('Document Studio: uploaded images', () => {
  it('rejects disguised, oversized and expanding files, removes metadata and encrypts', async () => {
    const { id } = await ok(w.a.owner, 'POST', `${root}/assets`, { type: 'LOGO', name: 'Checks' });
    const path = `${root}/assets/${id}/image`;
    const send = async (body: Buffer, type = 'image/png') =>
      (await raw(w.a.owner, 'POST', path, body, type)).status;
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>');
    expect(await send(svg)).toBe(400);
    expect(await send(svg, 'image/svg+xml')).toBe(400);
    expect(await send(png(8, [0, 0, 0, 0], undefined, 4000))).toBe(400);
    expect(await send(png(64, [0, 0, 0, 0], undefined, 8))).toBe(400);
    expect(await send(Buffer.alloc(600_000, 1))).toBe(413);
    expect((await db().documentAsset.findUniqueOrThrow({ where: { id } })).currentVersion).toBe(0);
    const secret = chunk('tEXt', Buffer.from('Comment private-location'));
    expect(await send(png(8, [1, 2, 3, 255], secret))).toBe(201);
    const image = await raw(w.a.owner, 'GET', path);
    expect(image.status).toBe(200);
    expect(image.headers.get('cache-control')).toContain('no-store');
    expect(image.bytes.includes('private-location')).toBe(false);
    const stored = await db().documentAssetVersion.findFirstOrThrow({ where: { assetId: id } });
    expect(Buffer.from(stored.ciphertext).includes('IHDR')).toBe(false);
  });
});

describe('Document Studio: templates', () => {
  it('duplicates, saves, publishes, versions, restores and archives', async () => {
    const list = await ok(w.a.owner, 'GET', `${root}/templates`);
    expect(list.standard.length).toBe(21);
    const created = await ok(w.a.owner, 'POST', `${root}/templates`, {
      sourceKey: 'std:invoice-modern',
      name: 'Own invoice',
    });
    const path = `${root}/templates/${created.id}`;
    const layout = { ...created.draft, title: { ...created.draft.title, align: 'center' } };
    const save = { name: 'Own invoice 2', revision: created.revision, layout };
    const saved = await ok(w.a.owner, 'PUT', path, save);
    expect(saved).toMatchObject({ name: 'Own invoice 2', revision: created.revision + 1 });
    expect(await status(w.a.owner, 'PUT', path, save)).toBe(409);
    // A draft can never be used for an official document.
    const inv = await invoice();
    const body = draft('invoice', inv.id, { templateKey: created.id });
    expect((await issue(w.a.owner, body)).status).toBe(404);
    expect((await ok(w.a.owner, 'POST', `${path}/publish`)).currentVersion).toBe(1);
    expect((await ok(w.a.owner, 'POST', `${path}/publish`)).currentVersion).toBe(2);
    const version = { where: { templateId: created.id }, data: { layout: {} } };
    await expect(db().documentTemplateVersion.updateMany(version)).rejects.toThrow();
    const restored = await ok(w.a.owner, 'POST', `${path}/restore`, {});
    expect(restored.draft).toEqual(created.draft);
    expect((await ok(w.a.owner, 'GET', `${path}/versions`)).length).toBe(2);
    await ok(w.a.owner, 'PUT', `${root}/templates/defaults`, {
      kind: 'invoice',
      templateKey: created.id,
    });
    await ok(w.a.owner, 'DELETE', path);
    expect((await ok(w.a.owner, 'GET', `${root}/templates`)).defaults.invoice).toBeUndefined();
  });
  it('refuses unknown blocks, scripts and a hidden total', async () => {
    const created = await ok(w.a.owner, 'POST', `${root}/templates`, {
      sourceKey: 'std:invoice-classic',
      name: 'Validation',
    });
    const path = `${root}/templates/${created.id}`;
    const put = (layout: object) =>
      status(w.a.owner, 'PUT', path, { name: 'Validation', revision: 1, layout });
    const d = created.draft;
    expect(await put({ ...d, blocks: [...d.blocks, { type: 'html', value: '<b>' }] })).toBe(400);
    expect(await put({ ...d, script: 'alert(1)' })).toBe(400);
    expect(await put({ ...d, blocks: d.blocks.filter((b: any) => b.type !== 'totals') })).toBe(400);
    expect(await status(w.a.accountant, 'DELETE', path)).toBe(403);
    await ok(w.a.owner, 'DELETE', path);
  });
  it('previews invented values and prints blank stationery without creating anything', async () => {
    const [template] = (await ok(w.a.owner, 'GET', `${root}/templates`)).standard;
    const state = async () => [
      await ledger(),
      await db().numberSequence.findMany({ where: { organizationId: w.ght.id } }),
      await db().issuedDocument.count(),
    ];
    const before = await state();
    const preview = await ok(w.a.owner, 'POST', `${root}/preview`, {
      kind: template.kind,
      layout: template.layout,
    });
    expect(preview.pages.length).toBe(1);
    expect(printed(preview)).toContain('SPÉCIMEN');
    for (const kind of ['quotation', 'proforma', 'invoice', 'payment_receipt']) {
      const file = await raw(w.a.owner, 'GET', `${root}/stationery?kind=${kind}&language=fr`);
      expect(file.status).toBe(200);
      expect(file.bytes.subarray(0, 5).toString()).toBe('%PDF-');
    }
    expect(await state()).toEqual(before);
  });
});

describe('Document Studio: issuing', () => {
  it('prints the exact recorded values and leaves every ledger untouched', async () => {
    const inv = await invoice();
    const before = await ledger();
    const body = draft('invoice', inv.id);
    expect((await issue(w.a.owner, { ...body, total: '1' })).status).toBe(400);
    const row = await issued(w.a.owner, body);
    expect(row).toMatchObject({ number: inv.number, total: '1000000', currency: 'GNF' });
    const doc = await ok(w.a.owner, 'GET', `${root}/documents/${row.id}`);
    expect(printed(doc)).toContain('1000000');
    expect(printed(doc).toLowerCase()).toContain('unmillion');
    for (let copy = 0; copy < 2; copy++) {
      const pdf = await raw(w.a.owner, 'GET', `${root}/documents/${row.id}/pdf`);
      expect(pdf.status).toBe(200);
      expect(pdf.headers.get('content-type')).toBe('application/pdf');
      expect(pdf.bytes.subarray(0, 5).toString()).toBe('%PDF-');
    }
    expect(await ledger()).toBe(before);
    const audit = await db().auditLog.findMany({ where: { resourceId: row.id } });
    expect(audit.map((a) => a.action).sort()).toEqual([
      'DOCUMENT_DOWNLOADED',
      'DOCUMENT_DOWNLOADED',
      'DOCUMENT_ISSUED',
    ]);
  });
  it('is idempotent and allows one valid document per record under concurrency', async () => {
    const inv = await invoice();
    const body = draft('invoice', inv.id);
    const same = await Promise.all(Array.from({ length: 5 }, () => issue(w.a.owner, body)));
    expect(same.map((r) => r.status)).toEqual([201, 201, 201, 201, 201]);
    expect(new Set(same.map((r) => r.body.id)).size).toBe(1);
    expect((await issue(w.a.owner, { ...body, language: 'en' })).status).toBe(409);
    expect((await issue(w.a.owner, draft('invoice', inv.id))).status).toBe(409);
    const other = await invoice();
    const race = await Promise.all(
      Array.from({ length: 5 }, () => issue(w.a.owner, draft('invoice', other.id))),
    );
    expect(race.filter((r) => r.status === 201).length).toBe(1);
    expect(race.filter((r) => r.status === 409).length).toBe(4);
    expect(await db().issuedDocument.count({ where: { sourceId: other.id } })).toBe(1);
  });
  it('prints one receipt per partial payment with the balance of that moment', async () => {
    const inv = await invoice();
    const first = await pay(inv.id, '400000');
    const second = await pay(inv.id, '350000');
    const data: any[] = [];
    // Issued in reverse order on purpose: the balance must not depend on when it is printed.
    for (const id of [second, first]) {
      const { id: document } = await issued(w.a.owner, draft('payment_receipt', id));
      const row = await db().issuedDocument.findUniqueOrThrow({ where: { id: document } });
      data.push((row.snapshot as any).data);
    }
    const invoiceTotal = '1000000';
    expect(data[0]).toMatchObject({
      total: '350000',
      invoiceTotal,
      paid: '750000',
      outstanding: '250000',
    });
    expect(data[1]).toMatchObject({
      total: '400000',
      invoiceTotal,
      paid: '400000',
      outstanding: '600000',
    });
    const unverified = await ok(
      w.a.owner,
      'POST',
      '/finance/payments',
      paymentBody(w.r.customerA, w.HQ, '1000', [{ invoiceId: inv.id, amount: '1000' }], 'GNF'),
    );
    expect((await issue(w.a.owner, draft('payment_receipt', unverified.id))).status).toBe(404);
  });
  it('gives a pro forma its own number without creating an invoice or revenue', async () => {
    const q = await ok(w.a.owner, 'POST', '/quotations', {
      customerId: w.r.customerA,
      branchId: w.HQ,
      title: 'Synthetic offer',
      currency: 'GNF',
      taxRate: '18',
      items: [{ description: 'Synthetic item', quantity: '3', unitPrice: '50000' }],
    });
    expect((await issue(w.a.owner, draft('proforma', q.id))).status).toBe(404);
    await ok(w.a.owner, 'POST', `/quotations/${q.id}/send`);
    const before = await ledger();
    const quotation = await issued(w.a.owner, draft('quotation', q.id));
    const proforma = await issued(w.a.owner, draft('proforma', q.id));
    expect(quotation).toMatchObject({ number: q.number, total: '177000' });
    expect(proforma.number).toMatch(/^PRO-\d{4}-\d{6}$/);
    expect(await ledger()).toBe(before);
  });
  it('voids the printed document only, then reissues a marked revision', async () => {
    const inv = await invoice();
    const first = await issued(w.a.owner, draft('invoice', inv.id));
    const path = `${root}/documents/${first.id}`;
    const reason = { reason: 'Wrong logo' };
    expect(await status(w.a.accountant, 'POST', `${path}/void`, reason)).toBe(403);
    const before = await ledger();
    await ok(w.a.owner, 'POST', `${path}/void`, reason);
    expect(await ledger()).toBe(before);
    const voided = await ok(w.a.owner, 'GET', path);
    expect(voided).toMatchObject({ status: 'VOID', voidReason: 'Wrong logo' });
    expect(printed(voided)).toContain('ANNUL');
    const again = await issued(w.a.owner, draft('invoice', inv.id));
    expect(again).toMatchObject({ number: inv.number, revision: 2 });
    expect(printed(await ok(w.a.owner, 'GET', `${root}/documents/${again.id}`))).toContain('(R2)');
  });
  it('keeps issued documents identical after identity, logo and template changes', async () => {
    const template = await ok(w.a.owner, 'POST', `${root}/templates`, {
      sourceKey: 'std:invoice-classic',
      name: 'History',
    });
    const path = `${root}/templates/${template.id}`;
    await ok(w.a.owner, 'POST', `${path}/publish`);
    const inv = await invoice();
    const body = draft('invoice', inv.id, { templateKey: template.id });
    const { id } = await issued(w.a.owner, body);
    const before = await ok(w.a.owner, 'GET', `${root}/documents/${id}`);
    const { company } = await ok(w.a.owner, 'GET', `${root}/brand`);
    const logo = company.brand.logoAssetId;
    const red = png(8, [200, 0, 0, 255]);
    await raw(w.a.owner, 'POST', `${root}/assets/${logo}/image`, red, 'image/png');
    expect((await saveBrand(w.a.owner, { commercialName: 'Renamed company' })).status).toBe(200);
    await ok(w.a.owner, 'PUT', path, {
      name: 'History',
      revision: 1,
      layout: { ...template.draft, title: { style: 'plain', align: 'right' } },
    });
    await ok(w.a.owner, 'POST', `${path}/publish`);
    await ok(w.a.owner, 'DELETE', path);
    const after = await ok(w.a.owner, 'GET', `${root}/documents/${id}`);
    expect(after.pages).toEqual(before.pages);
    expect(after.images).toEqual(before.images);
    expect(after.templateVersion).toBe(1);
    for (const data of [{ total: '1' }, { snapshot: {} }, { number: 'X' }, { drawingHash: 'x' }])
      await expect(db().issuedDocument.update({ where: { id }, data })).rejects.toThrow();
    await expect(db().issuedDocument.delete({ where: { id } })).rejects.toThrow();
    const edit = { where: { assetId: logo }, data: { width: 1 } };
    await expect(db().documentAssetVersion.updateMany(edit)).rejects.toThrow();
  });
  it('uses the establishment identity for its own documents only', async () => {
    const saved = await saveBrand(w.a.owner, { commercialName: 'Agence Kaloum' }, w.GN);
    expect(saved.status).toBe(200);
    const gn = await invoice(w.GN, w.r.customerB);
    const here = await issued(w.a.owner, draft('invoice', gn.id));
    const there = await issued(w.a.owner, draft('invoice', (await invoice()).id));
    const name = async (id: string) =>
      ((await db().issuedDocument.findUniqueOrThrow({ where: { id } })).snapshot as any).brand
        .commercialName;
    expect(await name(here.id)).toBe('Agence Kaloum');
    expect(await name(there.id)).toBe('Renamed company');
  });
});

describe('Document Studio: company lines and pictures', () => {
  it('keeps pictures in the identity, managed like the logo', async () => {
    expect(
      await status(w.a.accountant, 'POST', `${root}/assets`, { type: 'PHOTO', name: 'x' }),
    ).toBe(403);
    const photo = await asset(w.a.owner, 'PHOTO');
    const logo = await asset(w.a.owner, 'LOGO');
    const foreign = await asset(w.a.atlasAdmin, 'PHOTO');
    for (const photoAssetIds of [[logo], [foreign], [photo, photo], [randomUUID()]])
      expect((await saveBrand(w.a.owner, { photoAssetIds })).status).toBe(400);
    expect((await saveBrand(w.a.owner, { photoAssetIds: [photo] })).status).toBe(200);
    // Everyone who issues documents sees the pictures; no right or approval is involved.
    const rows = await ok(w.a.sales, 'GET', `${root}/assets`);
    expect(rows.map((r: any) => r.id)).toContain(photo);
    expect(await status(w.a.owner, 'PUT', `${root}/assets/${photo}/grants`, { userIds: [] })).toBe(
      400,
    );
  });
  it('prints typed lines and pictures, freezes them and leaves every ledger untouched', async () => {
    const created = await ok(w.a.owner, 'POST', `${root}/templates`, {
      sourceKey: 'std:invoice-carnet',
      name: 'Works invoice',
    });
    const path = `${root}/templates/${created.id}`;
    const d = created.draft;
    const blocks = [
      d.blocks[0],
      { type: 'photos', heightMm: 20 },
      { type: 'fields', labels: ['Chantier', 'Surface'] },
      ...d.blocks.slice(1),
    ];
    await ok(w.a.owner, 'PUT', path, {
      name: 'Works invoice',
      revision: 1,
      layout: { ...d, blocks },
    });
    await ok(w.a.owner, 'POST', `${path}/publish`);
    const inv = await invoice();
    const fields = [
      { label: 'Chantier', value: 'Immeuble Exemple' },
      { label: 'Surface', value: '240 m²' },
    ];
    const preview = await ok(w.a.owner, 'POST', `${root}/documents/preview`, {
      kind: 'invoice',
      sourceId: inv.id,
      templateKey: created.id,
      fields,
    });
    expect(preview.fieldLabels).toEqual(['Chantier', 'Surface']);
    expect(printed(preview)).toContain('Chantier:ImmeubleExemple');
    // Lines cannot carry more than text, nor exist without the template's captions.
    const bad = (extra: object) =>
      issue(w.a.owner, draft('invoice', inv.id, { templateKey: created.id, ...extra }));
    expect((await bad({ fields: [{ label: 'Chantier', value: 'x', total: '1' }] })).status).toBe(
      400,
    );
    expect((await bad({ fields: [{ label: 'Chantier', value: 'a\nb' }] })).status).toBe(400);
    expect(
      (
        await issue(
          w.a.owner,
          draft('invoice', inv.id, { templateKey: 'std:invoice-classic', fields }),
        )
      ).status,
    ).toBe(400);
    const before = await ledger();
    const body = draft('invoice', inv.id, { templateKey: created.id, fields });
    const document = await issued(w.a.owner, body);
    expect(await ledger()).toBe(before);
    const row = await db().issuedDocument.findUniqueOrThrow({ where: { id: document.id } });
    const snapshot = row.snapshot as any;
    expect(snapshot.data.fields).toEqual(fields);
    expect(snapshot.images.photo1).toBeTruthy();
    const opened = await ok(w.a.owner, 'GET', `${root}/documents/${document.id}`);
    expect(printed(opened)).toContain('Surface:240m²');
    expect(operations(opened).some((o) => o.src === 'photo1')).toBe(true);
    // Same request, other lines: refused rather than silently issued twice.
    expect(
      (await issue(w.a.owner, { ...body, fields: [{ label: 'Chantier', value: 'Autre' }] })).status,
    ).toBe(409);
    // Removing the picture later changes nothing already issued.
    expect((await saveBrand(w.a.owner, { photoAssetIds: [] })).status).toBe(200);
    const again = await ok(w.a.owner, 'GET', `${root}/documents/${document.id}`);
    expect(again.pages).toEqual(opened.pages);
  });
});

describe('Document Studio: stamps and signatures', () => {
  it('never follow from the right to issue a document', async () => {
    const stamp = await asset(w.a.owner, 'STAMP');
    const inv = await invoice();
    const body = draft('invoice', inv.id, { stampId: stamp });
    // The owner holds every permission, but this stamp was not assigned to them.
    expect((await issue(w.a.owner, body)).status).toBe(403);
    const unassigned = await createActor(w.ght, 'sales_manager', { alias: 'unassigned' });
    expect((await issue(unassigned, body)).status).toBe(403);
    // Reverse case: assigned and allowed to issue, without the permission to apply stamps.
    const issuer = await createActor(w.ght, 'accountant', {
      alias: 'issuer',
      permissions: w.a.accountant.permissions.filter((p) => p !== 'documents.stamps.apply'),
    });
    await grant(stamp, w.a.owner, issuer);
    expect(issuer.permissions).toContain('documents.issue');
    expect((await issue(issuer, body)).status).toBe(403);
    expect(await db().issuedDocument.count({ where: { sourceId: inv.id } })).toBe(0);

    const done = await issued(w.a.owner, body);
    const doc = await ok(w.a.owner, 'GET', `${root}/documents/${done.id}`);
    expect(operations(doc).some((o) => o.src === 'stamp')).toBe(true);
    expect(await db().documentAssetUse.findFirst({ where: { assetId: stamp } })).toMatchObject({
      status: 'USED',
      requestedBy: w.a.owner.userId,
      documentId: done.id,
      assetVersion: 1,
    });
    // The image itself is reserved to administrators.
    expect((await raw(issuer, 'GET', `${root}/assets/${stamp}/image`)).status).toBe(403);
    expect((await raw(w.a.sales, 'GET', `${root}/assets/${stamp}/image`)).status).toBe(403);
  });
  it('enforces document type, establishment, deactivation and revocation', async () => {
    const stamp = await asset(w.a.owner, 'STAMP', { kinds: ['quotation'] });
    const path = `${root}/assets/${stamp}`;
    await grant(stamp, w.a.owner);
    const inv = await invoice();
    const attempt = async () =>
      (await issue(w.a.owner, draft('invoice', inv.id, { stampId: stamp }))).status;
    expect(await attempt()).toBe(403);
    await ok(w.a.owner, 'PUT', path, { name: 'Synthetic', branchId: w.GN });
    expect(await attempt()).toBe(403);
    await ok(w.a.owner, 'PUT', path, { name: 'Synthetic' });
    await ok(w.a.owner, 'POST', `${path}/status`, { status: 'INACTIVE' });
    expect(await attempt()).toBe(403);
    await ok(w.a.owner, 'POST', `${path}/status`, { status: 'REVOKED' });
    expect(await status(w.a.owner, 'POST', `${path}/status`, { status: 'ACTIVE' })).toBe(409);
    expect(await attempt()).toBe(403);
    expect(await db().documentAssetGrant.count({ where: { assetId: stamp } })).toBe(0);
  });
  it('requires another person to approve a protected signature, once per document', async () => {
    const signature = await asset(w.a.owner, 'SIGNATURE', {
      requiresApproval: true,
      holderUserId: w.a.finance.userId,
      holderName: 'Synthetic Signatory',
      holderTitle: 'Directeur',
    });
    await grant(signature, w.a.owner);
    const request = (sourceId: string) =>
      ok(w.a.owner, 'POST', `${root}/approvals`, {
        assetId: signature,
        kind: 'invoice',
        sourceId,
      });
    const inv = await invoice();
    const body = draft('invoice', inv.id, { signatureId: signature });
    expect((await issue(w.a.owner, body)).status).toBe(409);
    const use = await request(inv.id);
    const decide = (actor: Actor, id: string) =>
      status(actor, 'POST', `${root}/approvals/${id}/decision`, { approve: true });
    expect(await decide(w.a.owner, use.id)).toBe(403);
    expect(await decide(w.a.accountant, use.id)).toBe(403);
    expect(await decide(w.a.finance, use.id)).toBe(201);
    const done = await issued(w.a.owner, body);
    const doc = await ok(w.a.owner, 'GET', `${root}/documents/${done.id}`);
    expect(printed(doc)).toContain('SyntheticSignatory');
    const used = await db().documentAssetUse.findUniqueOrThrow({ where: { id: use.id } });
    expect(used).toMatchObject({ status: 'USED', decidedBy: w.a.finance.userId });
    // The approval covered that document only.
    const other = await invoice();
    const again = () => issue(w.a.owner, draft('invoice', other.id, { signatureId: signature }));
    expect((await again()).status).toBe(409);
    // Replacing the image cancels an approval given for the previous one.
    expect(await decide(w.a.finance, (await request(other.id)).id)).toBe(201);
    const image = png(8, [9, 9, 9, 255]);
    await raw(w.a.owner, 'POST', `${root}/assets/${signature}/image`, image, 'image/png');
    expect((await again()).status).toBe(409);
  });
});

describe('Document Studio: isolation and roles', () => {
  it('hides every studio resource from another company', async () => {
    const stamp = await asset(w.a.owner, 'STAMP');
    const template = await ok(w.a.owner, 'POST', `${root}/templates`, {
      sourceKey: 'std:invoice-classic',
      name: 'Private',
    });
    await ok(w.a.owner, 'POST', `${root}/templates/${template.id}/publish`);
    const inv = await invoice();
    const doc = await issued(w.a.owner, draft('invoice', inv.id));
    const { company } = await ok(w.a.owner, 'GET', `${root}/brand`);
    const x = w.a.atlasAdmin;
    const link = { visibility: 'LINK', expiresHours: 1 };
    const denied: [string, string, unknown?][] = [
      ['GET', `${root}/documents/${doc.id}`],
      ['GET', `${root}/documents/${doc.id}/pdf`],
      ['POST', `${root}/documents/${doc.id}/void`, { reason: 'Attack' }],
      ['POST', `${root}/documents`, draft('invoice', inv.id)],
      ['POST', `${root}/documents/preview`, { kind: 'invoice', sourceId: inv.id }],
      ['GET', `${root}/assets/${stamp}/image`],
      ['PUT', `${root}/assets/${stamp}`, { name: 'Attack' }],
      ['POST', `${root}/assets/${stamp}/status`, { status: 'REVOKED' }],
      ['PUT', `${root}/assets/${stamp}/grants`, { userIds: [x.userId] }],
      ['PUT', `${root}/templates/${template.id}`, { name: 'A', revision: 1, layout: {} }],
      ['POST', `${root}/templates/${template.id}/publish`],
      ['DELETE', `${root}/templates/${template.id}`],
      ['POST', `${root}/templates`, { sourceKey: template.id, name: 'Copy' }],
      ['POST', '/commercial/shares', { kind: 'issued_document', resourceId: doc.id, ...link }],
    ];
    for (const [method, path, body] of denied)
      expect(await status(x, method, path, body), `${method} ${path}`).toBe(404);
    const stolen = await saveBrand(x, { logoAssetId: company.brand.logoAssetId });
    expect([400, 404]).toContain(stolen.status);
    const own = await atlasInvoice();
    expect((await issue(x, draft('invoice', own.id, { stampId: stamp }))).status).toBe(403);
    const foreign = draft('invoice', own.id, { templateKey: template.id });
    expect((await issue(x, foreign)).status).toBe(404);
    expect((await ok(x, 'GET', `${root}/documents`)).total).toBe(0);
    const visible = JSON.stringify([
      await ok(x, 'GET', `${root}/templates`),
      await ok(x, 'GET', `${root}/assets`),
      await ok(x, 'GET', `${root}/brand`),
      await ok(x, 'GET', `${root}/history`),
    ]);
    for (const secret of [stamp, template.id, 'Renamed company'])
      expect(visible).not.toContain(secret);
    // Naming the other company in the header does not help either.
    const forged = await call(x, 'GET', `${root}/documents/${doc.id}`, undefined, {
      orgId: w.ght.id,
    });
    expect([401, 403, 404]).toContain(forged.status);
  });
  it('respects establishments and role permissions', async () => {
    const hq = await issued(w.a.owner, draft('invoice', (await invoice()).id));
    expect(await status(w.a.branchManager, 'GET', `${root}/documents/${hq.id}`)).toBe(404);
    const gn = await invoice(w.GN, w.r.customerB);
    await issued(w.a.branchManager, draft('invoice', gn.id));
    const list = await ok(w.a.branchManager, 'GET', `${root}/documents`);
    expect(list.total).toBeGreaterThan(0);
    expect(list.rows.every((r: any) => r.branchId === w.GN)).toBe(true);
    for (const actor of [w.a.employee, w.a.guard, w.a.inventory])
      expect((await issue(actor, draft('invoice', gn.id))).status, actor.alias).toBe(403);
    expect(await status(w.a.customer, 'POST', `${root}/templates`, {})).toBe(403);
    expect(await status(w.a.customer, 'GET', `${root}/numbering`)).toBe(403);
  });
});

describe('Document Studio: numbering', () => {
  it('allocates consecutive unique numbers under concurrency and refuses reuse', async () => {
    const put = async (actor: Actor, body: object) =>
      status(actor, 'PUT', `${root}/numbering`, body);
    const kind = 'invoice';
    expect(await put(w.a.owner, { kind, prefix: 'INV' })).toBe(400);
    expect(await put(w.a.owner, { kind, prefix: "F'; --" })).toBe(400);
    expect(await put(w.a.accountant, { kind, prefix: 'FAC' })).toBe(403);
    expect(await put(w.a.owner, { kind, prefix: 'fac', startAt: 41 })).toBe(200);
    expect(await put(w.a.owner, { kind: 'quotation', prefix: 'FAC' })).toBe(409);
    const rows = await Promise.all(Array.from({ length: 6 }, () => invoice()));
    const year = new Date().getUTCFullYear();
    expect(rows.map((r) => r.number).sort()).toEqual(
      [41, 42, 43, 44, 45, 46].map((n) => `FAC-${year}-0000${n}`),
    );
    expect(await put(w.a.owner, { kind, prefix: 'FAC', startAt: 45 })).toBe(409);
    // The establishment series is independent, and so is another company's.
    expect(await put(w.a.owner, { kind, prefix: 'FAC-KAL', branchId: w.GN })).toBe(200);
    expect((await invoice(w.GN, w.r.customerB)).number).toBe(`FAC-KAL-${year}-000001`);
    expect((await invoice()).number).toBe(`FAC-${year}-000047`);
    expect(await put(w.a.atlasAdmin, { kind, prefix: 'FAC' })).toBe(200);
    expect((await atlasInvoice()).number).toBe(`FAC-${year}-000001`);
    expect(await put(w.a.owner, { kind: 'payment_receipt', prefix: 'REC' })).toBe(200);
    const payment = await pay((await invoice()).id, '10');
    const receipt = await issued(w.a.owner, draft('payment_receipt', payment));
    expect(receipt.number).toBe(`REC-${year}-000001`);
    // Staff find the customer with the number printed on that receipt; another company does not.
    const find = (actor: Actor) =>
      ok(actor, 'GET', `/records/customers?search=${receipt.number}`).then((r: any) =>
        r.data.map((c: any) => c.id),
      );
    expect(await find(w.a.owner)).toEqual([w.r.customerA]);
    expect(await find(w.a.atlasAdmin)).toEqual([]);
  });
});

describe('Document Studio: sharing', () => {
  const share = async (resourceId: string) => {
    const { id, shareUrl } = await ok(w.a.owner, 'POST', '/commercial/shares', {
      kind: 'issued_document',
      resourceId,
      visibility: 'LINK',
      expiresHours: 24,
    });
    return { id: id as string, token: /token=([\w-]+)$/.exec(shareUrl)![1] };
  };
  const open = (token: string, suffix = '') =>
    fetch(`${apiUrl()}/commercial/shared-link${suffix}`, {
      headers: { 'x-document-share-token': token },
    });
  it('opens one document through a revocable link and shows a later void', async () => {
    const doc = await issued(w.a.owner, draft('invoice', (await invoice()).id));
    const { token, id } = await share(doc.id);
    const view = await open(token);
    expect(view.status).toBe(200);
    const body = await view.json();
    expect(body).toMatchObject({ status: 'ISSUED', document: { number: doc.number } });
    expect(JSON.stringify(body)).not.toMatch(/versionId|sha256|createdBy|requestId|organization/);
    const pdf = await open(token, '/pdf');
    expect(pdf.headers.get('content-type')).toBe('application/pdf');
    await ok(w.a.owner, 'POST', `${root}/documents/${doc.id}/void`, { reason: 'Withdrawn' });
    expect((await (await open(token)).json()).status).toBe('VOID');
    await ok(w.a.owner, 'POST', `/commercial/shares/${id}/revoke`);
    expect((await open(token)).status).toBe(404);
    expect((await open(token, '/pdf')).status).toBe(404);
    const stored = await db().documentShare.findUniqueOrThrow({ where: { id } });
    expect(JSON.stringify(stored)).not.toContain(token);
  });
  it('stops working when it expires', async () => {
    const doc = await issued(w.a.owner, draft('invoice', (await invoice()).id));
    const { id } = await share(doc.id);
    const {
      id: _id,
      snapshot,
      ...row
    } = await db().documentShare.findUniqueOrThrow({
      where: { id },
    });
    // The database refuses to rewrite a share, so an already expired one is inserted.
    const token = randomBytes(32).toString('base64url');
    await db().documentShare.create({
      data: {
        ...row,
        snapshot: snapshot as object,
        tokenHash: createHash('sha256').update(token).digest('hex'),
        createdAt: new Date(Date.now() - 7_200_000),
        expiresAt: new Date(Date.now() - 1000),
      },
    });
    expect((await open(token)).status).toBe(404);
  });
});

describe('Document Studio: subscription limits', () => {
  it('are enforced by the backend, and a downgrade keeps issued documents', async () => {
    const x = w.a.atlasAdmin;
    await subscribe(w.atlas.id, 'business');
    const create = (sourceKey = 'std:invoice-classic') =>
      call(x, 'POST', `${root}/templates`, { sourceKey, name: 'Plan' });
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) {
      const t = await create();
      expect(t.status, JSON.stringify(t.body)).toBe(201);
      ids.push(t.body.id);
      await ok(x, 'POST', `${root}/templates/${t.body.id}/publish`);
    }
    const signature = await asset(x, 'SIGNATURE');
    const attempt = async (templateKey: string) =>
      issue(x, draft('invoice', (await atlasInvoice()).id, { templateKey }));
    const doc = await attempt(ids[2]);
    expect(doc.status, JSON.stringify(doc.body)).toBe(201);

    await subscribe(w.atlas.id, 'starter');
    expect((await create()).status).toBe(403);
    expect((await create('std:receipt-two-copies')).status).toBe(403);
    const second = { type: 'SIGNATURE', name: 'Second' };
    expect(await status(x, 'POST', `${root}/assets`, second)).toBe(403);
    expect((await saveBrand(x, { commercialName: 'Branch' }, w.AT)).status).toBe(403);
    expect((await attempt(ids[2])).status).toBe(403);
    expect((await attempt(ids[0])).status).toBe(201);
    // Nothing was deleted: the document stays readable and downloadable.
    const path = `${root}/documents/${doc.body.id}`;
    expect(await status(x, 'GET', path)).toBe(200);
    expect((await raw(x, 'GET', `${path}/pdf`)).status).toBe(200);
    expect(await db().documentTemplate.count({ where: { organizationId: w.atlas.id } })).toBe(3);
    expect(await db().documentAsset.count({ where: { id: signature } })).toBe(1);

    // An expired subscription is read-only, still with access to issued documents.
    await db().subscription.updateMany({
      where: { organizationId: w.atlas.id },
      data: {
        status: 'EXPIRED',
        endsAt: new Date(Date.now() - 86_400_000 * 10),
        graceEndsAt: new Date(Date.now() - 86_400_000 * 5),
      },
    });
    expect([402, 403]).toContain((await attempt(ids[0]).catch(() => ({ status: 403 }))).status);
    expect((await raw(x, 'GET', `${path}/pdf`)).status).toBe(200);
    await db().subscription.deleteMany({ where: { organizationId: w.atlas.id } });
  });
});

describe('Document Studio: GHT administration', () => {
  const admin = '/platform/document-studio/templates';
  it('is closed to companies, and availability rules apply to them immediately', async () => {
    for (const actor of [w.a.owner, w.a.atlasAdmin])
      expect(await status(actor, 'GET', admin), actor.alias).toBe(403);
    // The control plane is the organization that administers subscriptions.
    const settings = await db().platformBillingSettings.findUnique({
      where: { id: 'ght' },
      include: { organization: true },
    });
    const ght: Tenant = settings
      ? { ...settings.organization, branches: {}, roles: new Map() }
      : await createTenant('synthetic-ght-studio', []);
    const operator = await createActor(ght, 'platform_super_admin', { alias: 'studio-admin' });
    if (!settings) {
      expect(await status(operator, 'GET', admin)).toBe(503);
      await db().platformBillingSettings.create({
        data: { organizationId: ght.id, issuer: {}, updatedBy: operator.userId },
      });
    }
    const catalog = await call(operator, 'GET', admin);
    expect(catalog.status, JSON.stringify(catalog.body)).toBe(200);
    const key = 'std:invoice-modern';
    const rule = (active: boolean, organizationIds: string[] = []) =>
      ok(operator, 'PUT', `${admin}/${key}/availability`, {
        active,
        planKeys: [],
        organizationIds,
      });
    const sees = async (actor: Actor, wanted = key) =>
      (await ok(actor, 'GET', `${root}/templates`)).standard.some((t: any) => t.key === wanted);
    await rule(true, [w.atlas.id]);
    expect([await sees(w.a.owner), await sees(w.a.atlasAdmin)]).toEqual([false, true]);
    await rule(false);
    expect([await sees(w.a.owner), await sees(w.a.atlasAdmin)]).toEqual([false, false]);
    await rule(true);
    expect(await sees(w.a.owner)).toBe(true);

    const global = await ok(operator, 'POST', admin, {
      baseKey: 'std:invoice-classic',
      name: 'Collection commerce',
      industries: ['retail'],
    });
    expect(await sees(w.a.owner, global.id)).toBe(false);
    await ok(operator, 'POST', `${admin}/${global.id}/publish`);
    expect(await sees(w.a.owner, global.id)).toBe(true);
    const body = { name: 'Attack', revision: 1, layout: {} };
    expect(await status(w.a.owner, 'PUT', `${root}/templates/${global.id}`, body)).toBe(404);
    await issued(w.a.owner, draft('invoice', (await invoice()).id, { templateKey: global.id }));
    if (!settings) await db().platformBillingSettings.delete({ where: { id: 'ght' } });
  });
});
