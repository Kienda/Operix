import type { DocumentLanguage, StudioKind } from './schema';

const fr = {
  quotation: 'Devis',
  proforma: 'Facture pro forma',
  invoice: 'Facture',
  payment_receipt: 'Reçu de paiement',
  number: 'N°',
  date: 'Date',
  dueAt: 'Échéance',
  validUntil: 'Valable jusqu’au',
  subject: 'Objet',
  customer: 'Client',
  receivedFrom: 'Reçu de',
  address: 'Adresse',
  phone: 'Téléphone',
  email: 'E-mail',
  index: 'N°',
  description: 'Désignation',
  unit: 'Unité',
  quantity: 'Qté',
  unitPrice: 'Prix unitaire',
  discount: 'Remise',
  lineTotal: 'Montant',
  subtotal: 'Sous-total HT',
  tax: 'TVA',
  total: 'Total TTC',
  paid: 'Montant payé',
  outstanding: 'Reste à payer',
  asOf: 'Situation au',
  amountReceived: 'Montant reçu',
  inWords: 'La somme de',
  words_invoice: 'Arrêtée la présente facture à la somme de',
  words_proforma: 'Arrêtée la présente facture pro forma à la somme de',
  words_quotation: 'Arrêté le présent devis à la somme de',
  reference: 'Référence',
  purpose: 'Motif',
  purposeInvoices: 'Règlement de',
  purposeAdvance: 'Avance',
  invoiceTotal: 'Total facturé',
  thisPayment: 'Ce paiement',
  unallocated: 'Avance non affectée',
  method: 'Mode de paiement',
  cash: 'Espèces',
  orange_money: 'Orange Money',
  mtn_money: 'MTN Money',
  cheque: 'Chèque',
  transfer: 'Virement',
  merchant_code: 'Code marchand',
  card: 'Carte',
  other: 'Autre',
  bank: 'Coordonnées bancaires',
  mobileMoney: 'Paiement mobile',
  manager: 'Le Gérant',
  director: 'Le Responsable',
  cashier: 'Le Caissier',
  accountant: 'Le Comptable',
  treasurer: 'Le Trésorier',
  client: 'Le Client',
  stamp: 'Cachet',
  signature: 'Signature',
  page: 'Page',
  tel: 'Tél.',
  notPayment: 'Document sans valeur de facture ni de reçu.',
  specimen: 'SPÉCIMEN',
  void: 'ANNULÉ',
};
type Labels = typeof fr;
const en: Labels = {
  quotation: 'Quotation',
  proforma: 'Pro forma invoice',
  invoice: 'Invoice',
  payment_receipt: 'Payment receipt',
  number: 'No.',
  date: 'Date',
  dueAt: 'Due date',
  validUntil: 'Valid until',
  subject: 'Subject',
  customer: 'Customer',
  receivedFrom: 'Received from',
  address: 'Address',
  phone: 'Phone',
  email: 'Email',
  index: 'No.',
  description: 'Description',
  unit: 'Unit',
  quantity: 'Qty',
  unitPrice: 'Unit price',
  discount: 'Discount',
  lineTotal: 'Amount',
  subtotal: 'Subtotal',
  tax: 'Tax',
  total: 'Total',
  paid: 'Amount paid',
  outstanding: 'Balance due',
  asOf: 'As of',
  amountReceived: 'Amount received',
  inWords: 'The sum of',
  words_invoice: 'This invoice amounts to the sum of',
  words_proforma: 'This pro forma invoice amounts to the sum of',
  words_quotation: 'This quotation amounts to the sum of',
  reference: 'Reference',
  purpose: 'Purpose',
  purposeInvoices: 'Payment of',
  purposeAdvance: 'Advance',
  invoiceTotal: 'Invoiced total',
  thisPayment: 'This payment',
  unallocated: 'Unallocated advance',
  method: 'Payment method',
  cash: 'Cash',
  orange_money: 'Orange Money',
  mtn_money: 'MTN Money',
  cheque: 'Cheque',
  transfer: 'Bank transfer',
  merchant_code: 'Merchant code',
  card: 'Card',
  other: 'Other',
  bank: 'Bank details',
  mobileMoney: 'Mobile payment',
  manager: 'Manager',
  director: 'Authorized officer',
  cashier: 'Cashier',
  accountant: 'Accountant',
  treasurer: 'Treasurer',
  client: 'Customer',
  stamp: 'Stamp',
  signature: 'Signature',
  page: 'Page',
  tel: 'Tel.',
  notPayment: 'This document is neither an invoice nor a receipt.',
  specimen: 'SPECIMEN',
  void: 'VOID',
};
const ar: Labels = {
  quotation: 'عرض أسعار',
  proforma: 'فاتورة أولية',
  invoice: 'فاتورة',
  payment_receipt: 'إيصال دفع',
  number: 'رقم',
  date: 'التاريخ',
  dueAt: 'تاريخ الاستحقاق',
  validUntil: 'صالح حتى',
  subject: 'الموضوع',
  customer: 'العميل',
  receivedFrom: 'استلمنا من',
  address: 'العنوان',
  phone: 'الهاتف',
  email: 'البريد الإلكتروني',
  index: 'رقم',
  description: 'البيان',
  unit: 'الوحدة',
  quantity: 'الكمية',
  unitPrice: 'سعر الوحدة',
  discount: 'الخصم',
  lineTotal: 'المبلغ',
  subtotal: 'المجموع قبل الضريبة',
  tax: 'الضريبة',
  total: 'المجموع الكلي',
  paid: 'المبلغ المدفوع',
  outstanding: 'الباقي للدفع',
  asOf: 'الوضعية بتاريخ',
  amountReceived: 'المبلغ المستلم',
  inWords: 'المبلغ بالحروف',
  words_invoice: 'المبلغ بالحروف',
  words_proforma: 'المبلغ بالحروف',
  words_quotation: 'المبلغ بالحروف',
  reference: 'المرجع',
  purpose: 'السبب',
  purposeInvoices: 'تسديد',
  purposeAdvance: 'دفعة مقدمة',
  invoiceTotal: 'مجموع الفواتير',
  thisPayment: 'هذه الدفعة',
  unallocated: 'دفعة غير مخصصة',
  method: 'طريقة الدفع',
  cash: 'نقدا',
  orange_money: 'Orange Money',
  mtn_money: 'MTN Money',
  cheque: 'شيك',
  transfer: 'تحويل بنكي',
  merchant_code: 'رمز التاجر',
  card: 'بطاقة',
  other: 'أخرى',
  bank: 'البيانات البنكية',
  mobileMoney: 'الدفع عبر الهاتف',
  manager: 'المدير',
  director: 'المسؤول',
  cashier: 'أمين الصندوق',
  accountant: 'المحاسب',
  treasurer: 'أمين المال',
  client: 'العميل',
  stamp: 'الختم',
  signature: 'التوقيع',
  page: 'صفحة',
  tel: 'هاتف',
  notPayment: 'هذه الوثيقة ليست فاتورة ولا إيصالا.',
  specimen: 'نموذج',
  void: 'ملغى',
};
const LABELS: Record<DocumentLanguage, Labels> = { fr, en, ar };
export type LabelKey = keyof Labels;
export const label = (key: LabelKey, language: DocumentLanguage) => LABELS[language][key];
export const documentTitle = (kind: StudioKind, language: DocumentLanguage) =>
  label(kind, language);

/** Groups an exact decimal string. Never converts money to a floating-point number. */
export function formatAmount(
  value: string,
  currency: string,
  language: DocumentLanguage,
  showCurrency = true,
) {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value);
  if (!match) return value;
  const separator = language === 'en' ? ',' : '\u00a0';
  const whole = match[2].replace(/\B(?=(\d{3})+(?!\d))/g, separator);
  const cents =
    currency === 'GNF'
      ? ''
      : `${language === 'en' ? '.' : ','}${(match[3] ?? '').padEnd(2, '0').slice(0, 2)}`;
  return `${match[1]}${whole}${cents}${showCurrency ? `\u00a0${currency}` : ''}`;
}
export function formatQuantity(value: string, language: DocumentLanguage) {
  const [whole, fraction = ''] = value.split('.');
  const digits = fraction.replace(/0+$/, '');
  return (
    whole.replace(/\B(?=(\d{3})+(?!\d))/g, language === 'en' ? ',' : '\u00a0') +
    (digits ? `${language === 'en' ? '.' : ','}${digits}` : '')
  );
}
export function formatDate(value: string | null | undefined, language: DocumentLanguage) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value ?? '');
  if (!match) return '';
  return language === 'en'
    ? `${match[1]}-${match[2]}-${match[3]}`
    : `${match[3]}/${match[2]}/${match[1]}`;
}
/** Maps the free-text/code method stored on a payment to a printed tick box. */
export function paymentOption(method: string | null | undefined): LabelKey {
  const m = (method ?? '').toLowerCase().replace(/[\s_-]+/g, ' ');
  if (/orange/.test(m)) return 'orange_money';
  if (/mtn|mobile money/.test(m)) return 'mtn_money';
  if (/marchand|merchant/.test(m)) return 'merchant_code';
  if (/cash|esp[eè]ce/.test(m)) return 'cash';
  if (/cheque|chèque|check/.test(m)) return 'cheque';
  if (/bank|virement|transfer/.test(m)) return 'transfer';
  if (/card|carte/.test(m)) return 'card';
  return 'other';
}
