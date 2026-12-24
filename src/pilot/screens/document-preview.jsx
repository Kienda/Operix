import React from 'react';
import { ct } from '../commercial-i18n.js';
import './commercial.css';

export const PAYMENT_METHODS = ['Cash', 'Orange Money', 'MTN Mobile Money', 'Bank transfer', 'Cheque', 'Card', 'Other'];
/** Stored methods are English names or codes; anything a company typed itself is shown as is. */
export const methodLabel = (method, language) => {
  const key = `method.${method}`;
  const text = ct(key, language);
  return text === key ? method : text;
};

const DOTS = '………………………………………………………………';

/** The simple printed layout for invoices, receipts, statements and blank stationery. */
export function DocumentPreview({ document: d }) {
  const locale = d.language === 'fr' ? 'fr-FR' : 'en-GB';
  const tr = (key) => ct(key, d.language);
  const receipt = d.kind.includes('receipt') || d.kind.startsWith('cash_');
  const rows = d.blank ? Array.from({ length: d.format === 'thermal' ? 5 : 12 }, () => ({})) : (d.items ?? []);
  const money = (value) =>
    value == null
      ? ''
      : `${new Intl.NumberFormat(locale, { maximumFractionDigits: d.currency === 'GNF' ? 0 : 2 }).format(value)} ${d.currency ?? ''}`;
  const day = (value) =>
    new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${value.slice(0, 10)}T12:00:00Z`));
  const issued = d.issuedDate ?? d.issuedAt;
  return (
    <article className={`cx-document cx-${d.format}`} style={{ '--document-color': d.brand.color }} lang={d.language}>
      {d.status === 'CANCELLED' && <p className="cx-void">{tr('cancelled')}</p>}
      <header>
        <div>
          {d.brand.logo && <img className="cx-logo" src={d.brand.logo} alt={d.brand.company} />}
          <p className="cx-company">{d.brand.company}</p>
          {d.brand.address && <p>{d.brand.address}</p>}
          {(d.brand.phone || d.brand.email) && <p>{[d.brand.phone, d.brand.email].filter(Boolean).join(' · ')}</p>}
          {(d.brand.nif || d.brand.rccm) && (
            <p>{[d.brand.nif && `NIF: ${d.brand.nif}`, d.brand.rccm && `RCCM: ${d.brand.rccm}`].filter(Boolean).join(' · ')}</p>
          )}
        </div>
        <div>
          <h2>{d.title}</h2>
          {d.kind !== 'customer_statement' && (
            <p>
              {tr('number')}: {d.number ?? '……………………'}
            </p>
          )}
          <p>
            {tr('date')}: {issued ? day(issued) : '…… / …… / …………'}
          </p>
          {d.dueAt && (
            <p>
              {tr('due')}: {day(d.dueAt)}
            </p>
          )}
        </div>
      </header>
      <p className="cx-rule">
        <b>{tr(receipt ? 'received' : 'customer')}:</b> {d.customer?.name ?? DOTS}
      </p>
      {d.kind === 'customer_statement' && !d.blank ? (
        <>
          {d.truncated && <p>{tr('statementTruncated')}</p>}
          <table>
            <thead>
              <tr>
                {['number', 'date', 'total', 'paid', 'balance'].map((k) => (
                  <th key={k} scope="col">
                    {tr(k)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {d.entries.map((entry) => (
                <tr key={entry.number}>
                  <td>{entry.number}</td>
                  <td>{day(entry.date)}</td>
                  <td>{money(entry.total)}</td>
                  <td>{money(entry.paid)}</td>
                  <td>{money(entry.outstanding)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>
            {tr('collected')}: {money(d.collected)}
          </p>
        </>
      ) : receipt ? (
        <div className="cx-payment-fields">
          <p>
            {tr('amount')}: {money(d.total) || DOTS}
          </p>
          <p>{d.blank ? `${tr('reason')}: ${DOTS}` : `${tr('method')}: ${methodLabel(d.method, d.language)}`}</p>
          <p>
            {tr('reference')}: {d.blank ? DOTS : d.reference || '—'}
          </p>
          <p>
            {tr('balance')}: {d.blank ? DOTS : money(d.outstanding)}
          </p>
          {d.blank && (
            <p>{['Cash', 'Orange Money', 'MTN Mobile Money', 'Cheque'].map((m) => `☐ ${methodLabel(m, d.language)}`).join('　')}</p>
          )}
        </div>
      ) : (
        <table>
          <thead>
            <tr>
              {['description', 'quantity', 'discount', 'price', 'total'].map((k) => (
                <th key={k} scope="col">
                  {tr(k)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, n) => (
              <tr key={n}>
                <td>{row.description ?? ' '}</td>
                <td>
                  {row.quantity} {row.unit}
                </td>
                <td>{Number(row.discount) ? money(row.discount) : ''}</td>
                <td>{money(row.unitPrice)}</td>
                <td>{money(row.lineTotal)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {!receipt && (
        <div className="cx-totals">
          {d.subtotal != null && Number(d.tax) > 0 && (
            <p>
              {tr('subtotal')}: {money(d.subtotal)}
            </p>
          )}
          {d.kind !== 'customer_statement' && (
            <p>
              {tr('taxAmount')}
              {Number(d.taxRate) > 0 ? ` (${d.taxRate}%)` : ''}: {money(d.tax)}
            </p>
          )}
          <p>
            <b>
              {tr('total')}: {money(d.total)}
            </b>
          </p>
          <p>
            {tr('paid')}: {money(d.paid)}
          </p>
          <p>
            {tr('balance')}: {money(d.outstanding)}
          </p>
        </div>
      )}
      {d.brand.paymentInstructions && <p>{d.brand.paymentInstructions}</p>}
      {d.brand.terms && <p>{d.brand.terms}</p>}
      <footer>
        <span>{tr('signature')}</span>
        <span>{tr('clientSignature')}</span>
      </footer>
    </article>
  );
}
