import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '@operix/database';
import { jsonObject } from '../security/authorization';

export const DOCUMENT_TEMPLATES = {
  invoice: ['Invoice', 'Facture'],
  proforma: ['Pro forma invoice', 'Facture pro forma'],
  quotation: ['Quotation', 'Devis'],
  payment_receipt: ['Payment receipt', 'Reçu de paiement'],
  cash_disbursement: ['Cash disbursement voucher', 'Bon de sortie de caisse'],
  cash_entry: ['Cash entry voucher', 'Bon d’entrée de caisse'],
  purchase_order: ['Purchase order', 'Bon de commande'],
  delivery_note: ['Delivery note', 'Bon de livraison'],
  credit_note: ['Credit note', 'Avoir'],
  shipping_invoice: ['Shipping invoice', 'Facture d’expédition'],
  rent_receipt: ['Rent payment receipt', 'Reçu de paiement de loyer'],
  school_receipt: ['School payment receipt', 'Reçu scolaire'],
  customer_statement: ['Customer account statement', 'Relevé de compte client'],
} as const;
export type DocumentKind = keyof typeof DOCUMENT_TEMPLATES;
/** Embedded PNG only: no external fetches, SVG scripts or arbitrary file URLs. */
export function validLogo(value: unknown): value is string {
  if (
    typeof value !== 'string' ||
    value.length > 280000 ||
    !/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)
  )
    return false;
  const bytes = Buffer.from(value.split(',')[1], 'base64');
  return (
    bytes.length >= 24 &&
    bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' &&
    bytes.toString('ascii', 12, 16) === 'IHDR' &&
    bytes.readUInt32BE(16) > 0 &&
    bytes.readUInt32BE(16) <= 2048 &&
    bytes.readUInt32BE(20) > 0 &&
    bytes.readUInt32BE(20) <= 2048
  );
}
/** A small embedded JPEG, so every issued document keeps the pictures it was printed with. */
function validPhoto(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= 40000 &&
    /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(value)
  );
}
export const DOCUMENT_STYLES = ['carnet', 'cadre', 'sobre', 'bandeau'] as const;
const DESIGN_TEXT = {
  tagline: 240,
  secondName: 120,
  message: 160,
  signatureLeft: 60,
  signatureRight: 60,
  signer: 80,
  quantityLabel: 30,
} as const;
const COLOR = /^#[0-9a-f]{6}$/i;
const FORMATS = ['A4', 'A5', 'receipt', 'thermal'];
const isTextList = (value: unknown, max: number, length: number): value is string[] =>
  Array.isArray(value) &&
  value.length <= max &&
  value.every((v) => typeof v === 'string' && v.trim() !== '' && v.length <= length);
/** What a company may choose about the look of its documents. Anything else is refused. */
export function validDesign(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return Object.entries(value).every(([key, v]) => {
    if (Object.hasOwn(DESIGN_TEXT, key))
      return typeof v === 'string' && v.length <= DESIGN_TEXT[key as keyof typeof DESIGN_TEXT];
    switch (key) {
      case 'style':
        return (DOCUMENT_STYLES as readonly unknown[]).includes(v);
      case 'accent':
        return typeof v === 'string' && COLOR.test(v);
      case 'receiptFormat':
        return FORMATS.includes(v as string);
      case 'amountInWords':
        return typeof v === 'boolean';
      case 'fields':
        return isTextList(v, 3, 40);
      case 'photos':
        return Array.isArray(v) && v.length <= 3 && v.every(validPhoto);
      default:
        return false;
    }
  });
}
export function documentBrand(organization: { name: string; settings: unknown }) {
  const settings = jsonObject(organization.settings);
  const b = jsonObject(jsonObject(settings.business).branding);
  const text = (key: string, max = 1000) =>
    typeof b[key] === 'string' ? (b[key] as string).slice(0, max) : '';
  return {
    company: organization.name,
    logo: validLogo(b.logo) ? b.logo : '',
    address: text('address'),
    phone: text('phone', 100),
    email: text('email', 254),
    nif: text('nif', 100),
    rccm: text('rccm', 100),
    color: /^#[0-9a-f]{6}$/i.test(text('color')) ? text('color') : '#07354a',
    terms: text('terms', 4000),
    paymentInstructions: text('paymentInstructions', 2000),
    ...(validDesign(b.design) ? { design: jsonObject(b.design) as Prisma.InputJsonObject } : {}),
  };
}
/** The contact lines a printed document shows for a customer. */
export const contactDetails = (data: unknown) =>
  Object.fromEntries(
    Object.entries(jsonObject(data)).filter(
      ([k, v]) => ['address', 'phone', 'email'].includes(k) && typeof v === 'string',
    ),
  );
export function template(kind: string, language: string, format: string) {
  if (
    !Object.hasOwn(DOCUMENT_TEMPLATES, kind) ||
    !['en', 'fr'].includes(language) ||
    !FORMATS.includes(format)
  )
    throw new BadRequestException('Unsupported template, language or print format');
  return {
    version: 1,
    kind: kind as DocumentKind,
    language,
    format,
    title: DOCUMENT_TEMPLATES[kind as DocumentKind][language === 'fr' ? 1 : 0],
  };
}
