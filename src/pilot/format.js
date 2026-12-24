import { getLocale } from './i18n.js';

const DIGITS = { GNF: 0, USD: 2, EUR: 2 };
export const currencyDigits = (currency) => DIGITS[currency] ?? 2;

/** Formats a decimal string from the API without passing through float arithmetic for the digits. */
export function money(amount, currency) {
  if (amount === undefined || amount === null || amount === '') return '—';
  const digits = currencyDigits(currency);
  const [whole, fraction = ''] = String(amount).split('.');
  const grouped = new Intl.NumberFormat(getLocale(), { useGrouping: true }).format(BigInt(whole.replace('-', '')));
  const sign = whole.startsWith('-') ? '-' : '';
  const decimals = digits ? (getLocale().startsWith('fr') ? ',' : '.') + fraction.padEnd(digits, '0').slice(0, digits) : '';
  return `${sign}${grouped}${decimals} ${currency}`;
}

export function date(value) {
  if (!value) return '—';
  const d = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00Z`) : new Date(value);
  return Number.isFinite(d.getTime())
    ? new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', ...(value.length > 10 ? { timeStyle: 'short' } : {}) }).format(d)
    : '—';
}

/** A calendar day without the time, for due dates and lists. */
export const day = (value) => (value ? date(String(value).slice(0, 10)) : '—');

/** Stock and hours: up to four decimals, no trailing zeros. */
export function quantity(value) {
  if (value === undefined || value === null || value === '') return '—';
  return new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 4 }).format(Number(value));
}

/**
 * A number as people type it, "1 500,50" or "1,500.50", in the plain form the API expects.
 * In a currency without decimals a separator before three digits can only group thousands.
 */
export function plainNumber(text, currency) {
  const value = String(text ?? '').replace(/[\s\u00a0\u202f]/g, '');
  if (currency && !currencyDigits(currency) && /^\d{1,3}([.,]\d{3})+$/.test(value)) return value.replace(/[.,]/g, '');
  if (!getLocale().startsWith('fr') && /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(value)) return value.replaceAll(',', '');
  return value.replace(',', '.');
}

/** Short money for chart axes: 1,2 M. */
export const compact = (value) =>
  new Intl.NumberFormat(getLocale(), { notation: 'compact', maximumFractionDigits: 1 }).format(Number(value));

export const monthName = (key, style = 'short') =>
  new Intl.DateTimeFormat(getLocale(), { month: style, ...(style === 'long' ? { year: 'numeric' } : {}), timeZone: 'UTC' }).format(new Date(`${key}-15T12:00:00Z`));

/**
 * Downloads rows as CSV that Excel opens directly in French and English. A leading
 * apostrophe stops a typed value such as "=1+1" from running as a formula.
 */
export function downloadCsv(name, columns, rows) {
  const separator = getLocale().startsWith('fr') ? ';' : ',';
  const cell = (value) => {
    const raw = String(value ?? '');
    // Spreadsheets set to French read a decimal comma, and treat 12.50 as text or a date.
    const text = separator === ';' && /^-?\d+\.\d+$/.test(raw) ? raw.replace('.', ',') : raw;
    const safe = /^[=+\-@\t\r]/.test(text) && !/^-?\d+([.,]\d+)?$/.test(text) ? `'${text}` : text;
    return `"${safe.replaceAll('"', '""')}"`;
  };
  const lines = [columns.map((c) => cell(c.label)), ...rows.map((row) => columns.map((c) => cell(c.value(row))))];
  const blob = new Blob([`\uFEFF${lines.map((l) => l.join(separator)).join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `${name}-${today()}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export const today = () => new Date().toISOString().slice(0, 10);

// ---- exact decimal preview (BigInt fixed-point) for the quotation and invoice editors ----
const SCALE = 6n;
const pow = (n) => 10n ** n;
function toFixedPoint(text) {
  if (!/^\d+(\.\d+)?$/.test(String(text ?? '').trim())) return null;
  const [w, f = ''] = String(text).trim().split('.');
  return BigInt(w) * pow(SCALE) + BigInt((f + '000000').slice(0, Number(SCALE)));
}
function roundTo(value, digits) {
  const divisor = pow(SCALE - BigInt(digits));
  return ((value + divisor / 2n) / divisor) * divisor; // half-up, non-negative values
}
function fromFixedPoint(value, digits) {
  const whole = value / pow(SCALE);
  if (!digits) return whole.toString();
  const fraction = (value % pow(SCALE)).toString().padStart(Number(SCALE), '0').slice(0, digits);
  return `${whole}.${fraction}`;
}

/**
 * Mirrors the server's pricing rules for live feedback only. The saved
 * document always uses the totals the API computed. A line may carry a discount.
 */
export function previewTotals(items, taxRate, currency) {
  const digits = currencyDigits(currency);
  let subtotal = 0n;
  const lines = items.map((item) => {
    const q = toFixedPoint(item.quantity);
    const p = toFixedPoint(item.unitPrice);
    const discount = toFixedPoint(item.discount || '0');
    if (q === null || p === null || discount === null) return null;
    const line = roundTo((q * p) / pow(SCALE), digits) - discount;
    if (line < 0n) return null;
    subtotal += line;
    return fromFixedPoint(line, digits);
  });
  const rate = toFixedPoint(taxRate);
  if (rate === null || lines.includes(null)) return { lines, valid: false };
  const tax = roundTo((subtotal * rate) / pow(SCALE) / 100n, digits);
  return {
    valid: true,
    lines,
    subtotal: fromFixedPoint(subtotal, digits),
    tax: fromFixedPoint(tax, digits),
    total: fromFixedPoint(subtotal + tax, digits),
  };
}
