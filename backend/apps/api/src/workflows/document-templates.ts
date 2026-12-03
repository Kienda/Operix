import { BadRequestException } from '@nestjs/common';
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
  };
}
export function template(kind: string, language: string, format: string) {
  if (
    !Object.hasOwn(DOCUMENT_TEMPLATES, kind) ||
    !['en', 'fr'].includes(language) ||
    !['A4', 'A5', 'receipt', 'thermal'].includes(format)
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
