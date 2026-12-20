import type { DocumentData } from './layout';
import { EMPTY_BRAND, type Brand, type Layout, type LayoutBlock, type StudioKind } from './schema';

export const INDUSTRY_COLLECTIONS = [
  'general',
  'commerce',
  'retail',
  'wholesale',
  'seafood',
  'construction',
  'real_estate',
  'education',
  'association',
  'logistics',
  'printing',
  'services',
  'technology',
] as const;
export type Industry = (typeof INDUSTRY_COLLECTIONS)[number];
export type StandardTemplate = {
  key: string;
  kind: StudioKind;
  version: number;
  name: { fr: string; en: string };
  industries: Industry[];
  layout: Layout;
};

type Overrides = {
  page?: Partial<Layout['page']>;
  theme?: Partial<Layout['theme']>;
  header?: Partial<Layout['header']>;
  title?: Partial<Layout['title']>;
  footer?: Partial<Layout['footer']>;
  watermark?: Partial<Layout['watermark']>;
};
function make(blocks: LayoutBlock[], o: Overrides = {}): Layout {
  return {
    schema: 1,
    page: { format: 'A4', orientation: 'portrait', marginMm: 12, copies: 1, ...o.page },
    theme: {
      primary: 'brand',
      secondary: 'brand',
      font: 'sans',
      fontScale: 1,
      border: 'none',
      density: 'normal',
      ...o.theme,
    },
    header: {
      style: 'classic',
      logo: 'left',
      logoMm: 28,
      showSlogan: true,
      showContacts: true,
      showTaxIds: true,
      showArabic: false,
      showSecondaryLogo: false,
      ...o.header,
    },
    title: { style: 'band', align: 'center', ...o.title },
    blocks,
    footer: { text: '', showTerms: true, showPageNumbers: true, ...o.footer },
    watermark: { mode: 'none', opacity: 0.06, ...o.watermark },
  };
}
const meta = (style: 'line' | 'boxes' = 'line'): LayoutBlock => ({ type: 'meta', style });
const customer = (style: 'lines' | 'box' = 'box'): LayoutBlock => ({
  type: 'customer',
  style,
  fields: ['address', 'phone'],
});
const items = (
  style: 'grid' | 'lines' | 'banded',
  keys: (
    'index' | 'description' | 'unit' | 'quantity' | 'unitPrice' | 'discount' | 'lineTotal'
  )[] = ['index', 'description', 'unit', 'quantity', 'unitPrice', 'lineTotal'],
): LayoutBlock => ({ type: 'items', style, columns: keys.map((key) => ({ key })) });
const signatures: LayoutBlock = {
  type: 'signatures',
  left: 'client',
  right: 'director',
  stamp: 'right',
  signature: 'right',
};
const words = (style: 'line' | 'box' = 'line'): LayoutBlock => ({ type: 'amountWords', style });
const totals = (style: 'right' | 'full' = 'right'): LayoutBlock => ({ type: 'totals', style });
const bank: LayoutBlock = { type: 'bank' };
const receipt = (style: 'lines' | 'table'): LayoutBlock => ({
  type: 'receipt',
  style,
  fields: ['phone', 'purpose', 'reference'],
});
const methods: LayoutBlock = {
  type: 'paymentMethods',
  options: ['cash', 'orange_money', 'mtn_money', 'cheque', 'transfer'],
};
const thermalPage: Overrides = {
  page: { format: 'thermal80', marginMm: 4 },
  theme: { density: 'compact' },
  header: { logo: 'center', logoMm: 20 },
  title: { style: 'plain' },
  footer: { showPageNumbers: false, showTerms: false },
};

/**
 * Standard templates shipped with the product. They are original layouts holding no
 * company name, logo, phone, stamp or signature: those only ever come from the brand
 * kit of the company using them. Raise `version` whenever a layout changes; issued
 * documents keep the full layout they were printed with.
 */
export const STANDARD_TEMPLATES: StandardTemplate[] = [
  {
    key: 'std:invoice-classic',
    kind: 'invoice',
    version: 1,
    name: { fr: 'Facture classique', en: 'Classic invoice' },
    industries: ['general', 'commerce', 'wholesale', 'services', 'technology', 'construction'],
    layout: make([meta(), customer(), items('grid'), totals(), words(), bank, signatures]),
  },
  {
    key: 'std:invoice-modern',
    kind: 'invoice',
    version: 1,
    name: { fr: 'Facture moderne', en: 'Modern invoice' },
    industries: ['services', 'technology', 'printing', 'real_estate'],
    layout: make(
      [meta('boxes'), customer(), items('banded'), totals(), words('box'), bank, signatures],
      {
        theme: { font: 'modern', density: 'relaxed' },
        header: { logo: 'right' },
        title: { style: 'underlined', align: 'left' },
      },
    ),
  },
  {
    key: 'std:invoice-bilingual',
    kind: 'invoice',
    version: 1,
    name: { fr: 'Facture à en-tête français-arabe', en: 'Invoice with French-Arabic header' },
    industries: ['commerce', 'retail', 'wholesale', 'logistics'],
    layout: make([meta(), customer('lines'), items('grid'), totals('full'), words(), signatures], {
      page: { format: 'A5', marginMm: 8 },
      header: { style: 'split', logo: 'center', logoMm: 24, showArabic: true },
      title: { style: 'pill' },
      theme: { border: 'rounded', density: 'compact' },
    }),
  },
  {
    key: 'std:invoice-thermal',
    kind: 'invoice',
    version: 1,
    name: { fr: 'Facture ticket 80 mm', en: '80 mm till invoice' },
    industries: ['retail', 'commerce', 'seafood'],
    layout: make(
      [
        meta(),
        customer('lines'),
        items('lines', ['description', 'quantity', 'unitPrice', 'lineTotal']),
        totals(),
        words(),
      ],
      thermalPage,
    ),
  },
  {
    key: 'std:proforma-classic',
    kind: 'proforma',
    version: 1,
    name: { fr: 'Pro forma classique', en: 'Classic pro forma' },
    industries: ['general', 'commerce', 'wholesale', 'services', 'technology', 'construction'],
    layout: make([meta(), customer(), items('grid'), totals(), words(), bank, signatures]),
  },
  {
    key: 'std:proforma-modern',
    kind: 'proforma',
    version: 1,
    name: { fr: 'Pro forma moderne', en: 'Modern pro forma' },
    industries: ['services', 'technology', 'printing', 'logistics'],
    layout: make([meta('boxes'), customer(), items('lines'), totals(), words('box'), bank], {
      theme: { font: 'modern' },
      title: { style: 'pill', align: 'left' },
    }),
  },
  {
    key: 'std:quotation-classic',
    kind: 'quotation',
    version: 1,
    name: { fr: 'Devis classique', en: 'Classic quotation' },
    industries: ['general', 'commerce', 'services', 'construction'],
    layout: make([meta(), customer(), items('grid'), totals(), words(), signatures]),
  },
  {
    key: 'std:quotation-works',
    kind: 'quotation',
    version: 1,
    name: { fr: 'Devis de travaux', en: 'Works quotation' },
    industries: ['construction', 'real_estate', 'printing', 'services'],
    layout: make(
      [
        meta('boxes'),
        customer(),
        items('banded'),
        totals(),
        words('box'),
        {
          type: 'signatures',
          left: 'client',
          right: 'manager',
          stamp: 'right',
          signature: 'right',
        },
      ],
      { theme: { font: 'serif' }, title: { style: 'underlined' }, header: { style: 'centered' } },
    ),
  },
  {
    key: 'std:receipt-book',
    kind: 'payment_receipt',
    version: 1,
    name: { fr: 'Reçu de carnet (DL paysage)', en: 'Receipt book slip (DL landscape)' },
    industries: ['general', 'commerce', 'services', 'association', 'real_estate'],
    layout: make(
      [
        meta(),
        receipt('lines'),
        methods,
        {
          type: 'signatures',
          left: 'client',
          right: 'cashier',
          stamp: 'center',
          signature: 'right',
        },
      ],
      {
        page: { format: 'DL', orientation: 'landscape', marginMm: 5 },
        theme: { border: 'rounded', density: 'compact' },
        header: { style: 'split', logo: 'center', logoMm: 18, showSlogan: false },
        title: { style: 'pill' },
        footer: { showTerms: false, showPageNumbers: false },
      },
    ),
  },
  {
    key: 'std:receipt-a5',
    kind: 'payment_receipt',
    version: 1,
    name: { fr: 'Reçu A5', en: 'A5 receipt' },
    industries: ['general', 'commerce', 'services', 'technology', 'wholesale'],
    layout: make(
      [
        meta(),
        receipt('table'),
        {
          type: 'signatures',
          left: null,
          right: 'cashier',
          stamp: 'left',
          signature: 'right',
        },
      ],
      { page: { format: 'A5', marginMm: 10 }, footer: { showTerms: false } },
    ),
  },
  {
    key: 'std:receipt-two-copies',
    kind: 'payment_receipt',
    version: 1,
    name: { fr: 'Reçu en deux exemplaires', en: 'Two-copy receipt' },
    industries: ['education', 'association', 'real_estate'],
    layout: make(
      [
        meta(),
        receipt('lines'),
        methods,
        {
          type: 'signatures',
          left: 'client',
          right: 'accountant',
          stamp: 'center',
          signature: 'right',
        },
      ],
      {
        page: { copies: 2, marginMm: 9 },
        theme: { border: 'frame', density: 'compact' },
        header: { style: 'split', logo: 'center', logoMm: 20 },
        title: { style: 'band' },
        footer: { showTerms: false, showPageNumbers: false },
      },
    ),
  },
  {
    key: 'std:receipt-thermal80',
    kind: 'payment_receipt',
    version: 1,
    name: { fr: 'Reçu ticket 80 mm', en: '80 mm till receipt' },
    industries: ['retail', 'commerce', 'seafood'],
    layout: make([meta(), receipt('lines')], thermalPage),
  },
  {
    key: 'std:receipt-thermal58',
    kind: 'payment_receipt',
    version: 1,
    name: { fr: 'Reçu ticket 58 mm', en: '58 mm till receipt' },
    industries: ['retail', 'commerce', 'seafood'],
    layout: make([meta(), receipt('lines')], {
      ...thermalPage,
      page: { format: 'thermal58', marginMm: 3 },
      header: { logo: 'center', logoMm: 16 },
    }),
  },
  ...padStyles(),
];

/**
 * Four looks for invoices and receipts, inspired by the receipt books and invoice pads used
 * in Guinea: Carnet (a pad, ruled to the bottom), Cadre (framed), Sobre (plain) and Bandeau
 * (coloured band). They hold no company data either.
 */
function padStyles(): StandardTemplate[] {
  const looks = {
    carnet: {
      name: ['Carnet', 'Pad'],
      overrides: {
        theme: { border: 'none', density: 'normal' },
        header: { style: 'classic', logo: 'left' },
        title: { style: 'band', align: 'center' },
      },
      items: 'grid',
      fill: true,
    },
    cadre: {
      name: ['Cadre', 'Frame'],
      overrides: {
        theme: { border: 'rounded', density: 'normal', font: 'serif' },
        header: { style: 'centered', logo: 'center' },
        title: { style: 'underlined', align: 'center' },
      },
      items: 'grid',
      fill: true,
    },
    sobre: {
      name: ['Sobre', 'Plain'],
      overrides: {
        theme: { border: 'none', density: 'relaxed', font: 'modern' },
        header: { style: 'classic', logo: 'right' },
        title: { style: 'plain', align: 'left' },
      },
      items: 'lines',
      fill: false,
    },
    bandeau: {
      name: ['Bandeau', 'Band'],
      overrides: {
        theme: { border: 'none', density: 'normal' },
        header: { style: 'boxed', logo: 'center' },
        title: { style: 'band', align: 'left' },
      },
      items: 'banded',
      fill: false,
    },
  } as const;
  const sign = (right: 'director' | 'cashier'): LayoutBlock => ({
    type: 'signatures',
    left: 'client',
    right,
    stamp: 'right',
    signature: 'right',
  });
  return Object.entries(looks).flatMap(([key, look]) => [
    {
      key: `std:invoice-${key}`,
      kind: 'invoice' as const,
      version: 1,
      name: { fr: `Facture ${look.name[0]}`, en: `${look.name[1]} invoice` },
      industries: ['general', 'commerce', 'retail', 'construction', 'services'] as Industry[],
      layout: make(
        [
          meta('boxes'),
          customer('lines'),
          { ...items(look.items), ...(look.fill ? { fill: true } : {}) },
          totals(),
          words(key === 'sobre' ? 'line' : 'box'),
          sign('director'),
        ],
        look.overrides,
      ),
    },
    {
      key: `std:receipt-${key}`,
      kind: 'payment_receipt' as const,
      version: 1,
      name: { fr: `Reçu ${look.name[0]}`, en: `${look.name[1]} receipt` },
      industries: ['general', 'commerce', 'retail', 'services', 'association'] as Industry[],
      layout: make([meta('boxes'), receipt('lines'), methods, sign('cashier')], {
        ...look.overrides,
        page: { format: 'A5', marginMm: 9 },
        footer: { showTerms: false, showPageNumbers: false },
      }),
    },
  ]);
}

/** Invented values used by previews. Never replaced by real customer records. */
export const SAMPLE_BRAND: Brand = {
  ...EMPTY_BRAND,
  legalName: 'Société Exemple SARL',
  commercialName: 'Entreprise Exemple',
  nameAr: 'شركة المثال',
  slogan: 'Votre slogan ici',
  sloganAr: 'شعاركم هنا',
  address: 'Quartier Exemple, Conakry',
  addressAr: 'حي المثال، كوناكري',
  phones: ['+224 600 00 00 00'],
  email: 'contact@example.com',
  nif: '000000000',
  rccm: 'GN.TCC.0000.A.00000',
};
export function sampleData(kind: StudioKind): DocumentData {
  const common = {
    issuedDate: '2026-01-15',
    currency: 'GNF',
    customer: {
      name: 'Client Exemple',
      address: 'Quartier Démo, Conakry',
      phone: '+224 600 00 00 01',
      email: 'client@example.com',
    },
  };
  if (kind === 'payment_receipt')
    return {
      ...common,
      number: 'REC-2026-000001',
      total: '2000000',
      invoiceTotal: '3540000',
      paid: '2000000',
      outstanding: '1540000',
      invoices: ['FAC-2026-000001'],
      method: 'orange_money',
      reference: 'OM-EXEMPLE-01',
    };
  return {
    ...common,
    number: { invoice: 'FAC', proforma: 'PRO', quotation: 'DEV' }[kind] + '-2026-000001',
    ...(kind === 'invoice' ? { dueAt: '2026-02-14' } : { validUntil: '2026-02-14' }),
    ...(kind === 'invoice' ? {} : { subject: 'Fournitures de bureau' }),
    items: [
      {
        description: 'Article de démonstration',
        unit: 'pièce',
        quantity: '10',
        unitPrice: '150000',
        discount: '0',
        lineTotal: '1500000',
      },
      {
        description: 'Prestation de service avec une désignation un peu plus longue',
        unit: 'heure',
        quantity: '7.5',
        unitPrice: '200000',
        discount: '0',
        lineTotal: '1500000',
      },
    ],
    subtotal: '3000000',
    tax: '540000',
    taxRate: '18',
    total: '3540000',
    ...(kind === 'invoice' ? { paid: '0', outstanding: '3540000' } : {}),
  };
}
