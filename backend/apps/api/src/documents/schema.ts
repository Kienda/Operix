import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';

/** Document kinds personalised in Phase 1. Each is generated from one existing record type. */
export const STUDIO_KINDS = ['quotation', 'proforma', 'invoice', 'payment_receipt'] as const;
export type StudioKind = (typeof STUDIO_KINDS)[number];
export const DOCUMENT_LANGUAGES = ['fr', 'en', 'ar'] as const;
export type DocumentLanguage = (typeof DOCUMENT_LANGUAGES)[number];

/** Portrait millimetres. Thermal rolls have no fixed height: the page ends after the content. */
export const PAPER = {
  A4: [210, 297],
  A5: [148, 210],
  A6: [105, 148],
  DL: [99, 210],
  thermal80: [80, 0],
  thermal58: [58, 0],
} as const;
export const PAGE_FORMATS = [...Object.keys(PAPER), 'custom'] as unknown as [
  'custom',
  ...(keyof typeof PAPER)[],
];
export const FONT_FAMILIES = ['sans', 'modern', 'serif'] as const;
export const ITEM_COLUMNS = [
  'index',
  'description',
  'unit',
  'quantity',
  'unitPrice',
  'discount',
  'lineTotal',
] as const;
export type ItemColumn = (typeof ITEM_COLUMNS)[number];
/** Financial captions are fixed: only descriptive headings may be renamed. */
export const RENAMABLE_COLUMNS: readonly ItemColumn[] = ['description', 'unit', 'quantity'];
export const PAYMENT_OPTIONS = [
  'cash',
  'orange_money',
  'mtn_money',
  'cheque',
  'transfer',
  'merchant_code',
  'card',
] as const;
export const MAX_FIELDS = 3;
export const MAX_PHOTOS = 3;
export const SIGNATORIES = [
  'manager',
  'director',
  'cashier',
  'accountant',
  'treasurer',
  'client',
] as const;

/** Plain, printable text. Control characters and bidirectional overrides could disguise content. */
// eslint-disable-next-line no-control-regex -- rejecting control characters is the purpose
const UNSAFE = /[\u0000-\u0009\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/;
const text = (max: number) =>
  z
    .string()
    .max(max)
    .refine((v) => !UNSAFE.test(v), {
      message: 'Unsupported control characters',
    });
const line = (max: number) =>
  text(max).refine((v) => !v.includes('\n'), { message: 'One line expected' });
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const themeColor = z.union([z.literal('brand'), hex]);

const column = z.strictObject({ key: z.enum(ITEM_COLUMNS), label: line(24).optional() });
const block = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('meta'), style: z.enum(['line', 'boxes']) }),
  z.strictObject({
    type: z.literal('customer'),
    style: z.enum(['lines', 'box']),
    fields: z.array(z.enum(['address', 'phone', 'email'])).max(3),
  }),
  z.strictObject({
    type: z.literal('items'),
    style: z.enum(['grid', 'lines', 'banded']),
    columns: z.array(column).min(2).max(ITEM_COLUMNS.length),
    /** Empty ruled lines down to the end of the page, as on a printed pad. */
    fill: z.boolean().optional(),
  }),
  /** The company's own lines, such as a building site or a surface; filled in when issuing. */
  z.strictObject({
    type: z.literal('fields'),
    labels: z
      .array(line(40).refine((v) => v.trim() !== '', { message: 'A line needs a caption' }))
      .min(1)
      .max(MAX_FIELDS),
  }),
  /** The company's pictures, side by side. */
  z.strictObject({ type: z.literal('photos'), heightMm: z.number().min(12).max(45) }),
  z.strictObject({ type: z.literal('totals'), style: z.enum(['right', 'full']) }),
  z.strictObject({ type: z.literal('amountWords'), style: z.enum(['line', 'box']) }),
  z.strictObject({
    type: z.literal('receipt'),
    style: z.enum(['lines', 'table']),
    fields: z.array(z.enum(['address', 'phone', 'reference', 'purpose'])).max(4),
  }),
  z.strictObject({
    type: z.literal('paymentMethods'),
    options: z.array(z.enum(PAYMENT_OPTIONS)).min(1).max(PAYMENT_OPTIONS.length),
  }),
  z.strictObject({ type: z.literal('bank') }),
  z.strictObject({
    type: z.literal('note'),
    text: text(500),
    style: z.enum(['plain', 'box', 'accent']),
  }),
  z.strictObject({
    type: z.literal('signatures'),
    left: z.enum(SIGNATORIES).nullable(),
    right: z.enum(SIGNATORIES).nullable(),
    stamp: z.enum(['left', 'center', 'right']),
    signature: z.enum(['left', 'right']),
    /** Own captions and printed names, replacing the standard role captions. */
    leftLabel: line(60).optional(),
    rightLabel: line(60).optional(),
    leftName: line(80).optional(),
    rightName: line(80).optional(),
  }),
  z.strictObject({ type: z.literal('spacer'), mm: z.number().min(2).max(40) }),
]);
export type LayoutBlock = z.infer<typeof block>;

const layout = z.strictObject({
  schema: z.literal(1),
  page: z.strictObject({
    format: z.enum(PAGE_FORMATS),
    orientation: z.enum(['portrait', 'landscape']),
    widthMm: z.number().min(58).max(297).optional(),
    heightMm: z.number().min(60).max(420).optional(),
    /** Most office printers cannot print closer than about 5 mm (rolls: 2 mm) to the edge. */
    marginMm: z.number().min(2).max(30),
    copies: z.number().int().min(1).max(4),
  }),
  theme: z.strictObject({
    primary: themeColor,
    secondary: themeColor,
    font: z.enum(FONT_FAMILIES),
    fontScale: z.number().min(0.85).max(1.25),
    border: z.enum(['none', 'frame', 'rounded']),
    density: z.enum(['compact', 'normal', 'relaxed']),
  }),
  header: z.strictObject({
    style: z.enum(['classic', 'split', 'centered', 'boxed']),
    logo: z.enum(['left', 'center', 'right', 'none']),
    logoMm: z.number().min(8).max(45),
    showSlogan: z.boolean(),
    showContacts: z.boolean(),
    showTaxIds: z.boolean(),
    showArabic: z.boolean(),
    showSecondaryLogo: z.boolean(),
  }),
  title: z.strictObject({
    style: z.enum(['band', 'pill', 'underlined', 'plain']),
    align: z.enum(['left', 'center', 'right']),
  }),
  blocks: z.array(block).min(2).max(16),
  footer: z.strictObject({
    text: text(300),
    showTerms: z.boolean(),
    showPageNumbers: z.boolean(),
  }),
  watermark: z.strictObject({
    mode: z.enum(['none', 'text', 'logo']),
    opacity: z.number().min(0.03).max(0.15),
  }),
});
export type Layout = z.infer<typeof layout>;

const REQUIRED: Record<StudioKind, LayoutBlock['type'][]> = {
  quotation: ['meta', 'customer', 'items', 'totals'],
  proforma: ['meta', 'customer', 'items', 'totals'],
  invoice: ['meta', 'customer', 'items', 'totals'],
  payment_receipt: ['meta', 'receipt'],
};
const FORBIDDEN: Record<StudioKind, LayoutBlock['type'][]> = {
  quotation: ['receipt', 'paymentMethods'],
  proforma: ['receipt', 'paymentMethods'],
  invoice: ['receipt'],
  payment_receipt: ['items', 'totals', 'customer', 'amountWords', 'fields'],
};

function invalid(message: string): never {
  throw new BadRequestException(`Invalid template layout: ${message}`);
}
function fail(prefix: string, error: z.ZodError): never {
  const issue = error.issues[0];
  throw new BadRequestException(
    `${prefix}: ${issue.path.join('.') || 'document'} — ${issue.message}`,
  );
}

/**
 * The only way a layout enters the system. It is data, never markup: unknown keys are
 * rejected, text is drawn as text, and the blocks carrying legally or financially
 * relevant content cannot be left out, duplicated or relabelled.
 */
export function parseLayout(kind: StudioKind, raw: unknown): Layout {
  const result = layout.safeParse(raw);
  if (!result.success) fail('Invalid template layout', result.error);
  const value = result.data;
  const { page } = value;
  const thermal = page.format.startsWith('thermal');
  if (page.format === 'custom') {
    if (!page.widthMm || !page.heightMm) invalid('a custom size needs a width and a height');
  } else if (page.widthMm !== undefined || page.heightMm !== undefined)
    invalid('width and height apply to a custom size only');
  if (thermal && (page.orientation !== 'portrait' || page.copies !== 1))
    invalid('thermal receipts are printed one by one in portrait');
  if (!thermal && page.marginMm < 5) invalid('keep at least 5 mm of print margin');
  if (page.orientation === 'landscape' && page.copies > 2)
    invalid('at most two copies fit side by side');
  const cell = cellSize(value);
  if (!thermal && (cell.widthMm < 80 || cell.heightMm < 70))
    invalid('each copy needs at least 80 × 70 mm');
  if (value.page.marginMm * 2 > cell.widthMm / 2) invalid('margins are too wide for this paper');

  const types = value.blocks.map((b) => b.type);
  for (const required of REQUIRED[kind])
    if (!types.includes(required)) invalid(`the "${required}" section is required`);
  for (const type of types) {
    if (FORBIDDEN[kind].includes(type)) invalid(`the "${type}" section does not apply here`);
    if (!['note', 'spacer'].includes(type) && types.filter((t) => t === type).length > 1)
      invalid(`the "${type}" section can only appear once`);
  }
  for (const b of value.blocks) {
    if (b.type === 'fields') {
      const captions = b.labels.map((t) => t.trim().toLocaleLowerCase('fr'));
      if (new Set(captions).size !== captions.length) invalid('each line needs its own caption');
    }
    if (b.type !== 'items') continue;
    const keys = b.columns.map((c) => c.key);
    if (new Set(keys).size !== keys.length) invalid('a column can only appear once');
    if (b.fill && thermal) invalid('a till roll has no page to fill');
    for (const key of ['description', 'lineTotal'] as const)
      if (!keys.includes(key)) invalid(`the "${key}" column is required`);
    if (b.columns.some((c) => c.label && !RENAMABLE_COLUMNS.includes(c.key)))
      invalid('financial column headings cannot be renamed');
  }
  if (kind === 'invoice' && !value.header.showTaxIds)
    invalid('an invoice always shows the company NIF and RCCM');
  return value;
}

/** Size of one printed document once the sheet is divided into copies. */
export function cellSize(value: Layout) {
  const { page } = value;
  const [w, h] =
    page.format === 'custom'
      ? [page.widthMm!, page.heightMm!]
      : PAPER[page.format as keyof typeof PAPER];
  const thermal = page.format.startsWith('thermal');
  const landscape = page.orientation === 'landscape';
  const sheetW = landscape ? Math.max(w, h) : thermal ? w : Math.min(w, h);
  const sheetH = thermal ? 0 : landscape ? Math.min(w, h) : Math.max(w, h);
  return {
    thermal,
    landscape,
    sheetW,
    sheetH,
    widthMm: landscape ? sheetW / page.copies : sheetW,
    heightMm: landscape ? sheetH : sheetH / page.copies,
  };
}

/** Options reserved for plans that include the advanced layout. */
export function advancedOptions(value: Layout): string[] {
  const used: string[] = [];
  if (value.page.format === 'custom') used.push('custom paper size');
  if (value.page.copies > 1) used.push('several copies per sheet');
  if (value.watermark.mode !== 'none') used.push('watermark');
  if (value.blocks.some((b) => b.type === 'items' && b.columns.some((c) => c.label)))
    used.push('renamed columns');
  if (value.blocks.filter((b) => b.type === 'note').length > 1) used.push('several notes');
  return used;
}

const brand = z.strictObject({
  legalName: line(160),
  commercialName: line(160),
  nameAr: line(160),
  slogan: line(160),
  sloganAr: line(160),
  address: text(300),
  addressAr: text(300),
  phones: z.array(line(40)).max(4),
  email: line(254).refine((v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), {
    message: 'Invalid e-mail address',
  }),
  website: line(200),
  nif: line(60),
  rccm: line(80),
  bank: text(600),
  mobileMoney: text(600),
  headerNote: line(200),
  footer: text(300),
  terms: text(2000),
  watermark: line(40),
  primaryColor: hex,
  secondaryColor: hex,
  font: z.enum(FONT_FAMILIES),
  language: z.enum(DOCUMENT_LANGUAGES),
  logoAssetId: z.uuid().nullable(),
  secondaryLogoAssetId: z.uuid().nullable(),
  /** Identities saved before pictures existed have none. */
  photoAssetIds: z.array(z.uuid()).max(MAX_PHOTOS).default([]),
});
export type Brand = z.infer<typeof brand>;
export const EMPTY_BRAND: Brand = {
  legalName: '',
  commercialName: '',
  nameAr: '',
  slogan: '',
  sloganAr: '',
  address: '',
  addressAr: '',
  phones: [],
  email: '',
  website: '',
  nif: '',
  rccm: '',
  bank: '',
  mobileMoney: '',
  headerNote: '',
  footer: '',
  terms: '',
  watermark: '',
  primaryColor: '#03858E',
  secondaryColor: '#FFC41D',
  font: 'sans',
  language: 'fr',
  logoAssetId: null,
  secondaryLogoAssetId: null,
  photoAssetIds: [],
};
export function parseBrand(raw: unknown): Brand {
  const result = brand.safeParse(raw);
  if (!result.success) fail('Invalid company identity', result.error);
  return result.data;
}

export type FieldValue = { label: string; value: string };
const fieldValues = z.array(z.strictObject({ label: line(40), value: line(200) })).max(MAX_FIELDS);
/**
 * The values typed for the template's own lines. Captions must be the template's, in order;
 * an empty value prints an empty line. Nothing here can change an amount.
 */
export function parseFieldValues(layout: Layout, raw: unknown): FieldValue[] {
  const block = layout.blocks.find((b) => b.type === 'fields');
  const result = fieldValues.safeParse(raw ?? []);
  if (!result.success) fail('Invalid document lines', result.error);
  const given = result.data;
  if (!block) {
    if (given.some((f) => f.value.trim()))
      throw new BadRequestException('This template has no lines of its own');
    return [];
  }
  return block.labels.map((label) => ({
    label,
    value: (given.find((f) => f.label === label)?.value ?? '').trim(),
  }));
}
