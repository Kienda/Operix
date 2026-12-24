import React, { useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { api } from '../api.js';
import { t } from '../i18n.js';
import { day, downloadCsv, money, monthName, quantity } from '../format.js';
import { Field, PageHeader, StateView, useResource } from '../ui.jsx';
import { CURRENCIES } from './common.jsx';
import { CurrencyChips, Receivables, SalesChart } from './dashboard.jsx';
import { methodLabel } from './document-preview.jsx';
import { has } from './launch-ui.jsx';

const iso = (year, month, dayOfMonth) => new Date(Date.UTC(year, month, dayOfMonth)).toISOString().slice(0, 10);
/** First and last day of the usual accounting periods; day 0 is the last day of the month before. */
const PERIODS = {
  month: (y, m) => [iso(y, m, 1), iso(y, m + 1, 0)],
  lastMonth: (y, m) => [iso(y, m - 1, 1), iso(y, m, 0)],
  quarter: (y, m) => [iso(y, m - (m % 3), 1), iso(y, m - (m % 3) + 3, 0)],
  year: (y) => [iso(y, 0, 1), iso(y, 12, 0)],
  lastYear: (y) => [iso(y - 1, 0, 1), iso(y - 1, 12, 0)],
};
const period = (key) => {
  const now = new Date();
  return PERIODS[key](now.getUTCFullYear(), now.getUTCMonth());
};

export default function Reports({ session }) {
  const home = session.organization.defaultCurrency;
  const [preset, setPreset] = useState('year');
  const [[from, to], setRange] = useState(() => period('year'));
  const [currency, setCurrency] = useState(CURRENCIES.includes(home) ? home : 'GNF');
  const valid = from && to && from <= to;
  const report = useResource(
    () => (valid ? api(`/finance/report?${new URLSearchParams({ from, to, currency })}`) : Promise.reject(new Error(t('reports.badRange')))),
    [from, to, currency],
  );
  const overview = useResource(() => api('/finance/overview'), [session.organization.id]);
  const custom = (index) => (event) => {
    setPreset('');
    setRange((range) => range.map((value, i) => (i === index ? event.target.value : value)));
  };
  const owed = overview.data?.currencies.find((c) => c.currency === currency);
  return (
    <>
      <PageHeader
        title={t('reports.title')}
        description={t('reports.subtitle')}
        actions={
          <>
            <button
              type="button"
              className="px-btn px-btn-secondary"
              disabled={!report.data}
              onClick={() =>
                downloadCsv(
                  t('reports.file'),
                  [
                    { label: t('attendance.month'), value: (m) => m.month },
                    { label: t('quotes.currency'), value: () => currency },
                    { label: t('dashboard.invoiced'), value: (m) => m.invoiced },
                    { label: t('reports.tax'), value: (m) => m.tax },
                    { label: t('dashboard.collected'), value: (m) => m.collected },
                  ],
                  report.data.months,
                )
              }
            >
              <Download aria-hidden="true" /> {t('common.exportCsv')}
            </button>
            <button type="button" className="px-btn px-btn-secondary" disabled={!report.data} onClick={() => window.print()}>
              <Printer aria-hidden="true" /> {t('quotes.print')}
            </button>
          </>
        }
      />
      <div className="px-filters px-no-print">
        <Field label={t('reports.from')}>{(p) => <input {...p} type="date" required value={from} max={to || undefined} onChange={custom(0)} />}</Field>
        <Field label={t('reports.to')}>{(p) => <input {...p} type="date" required value={to} min={from || undefined} onChange={custom(1)} />}</Field>
        <CurrencyChips currencies={CURRENCIES} value={currency} onChange={setCurrency} />
      </div>
      <div className="px-chips px-no-print" role="group" aria-label={t('reports.period')}>
        {Object.keys(PERIODS).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={preset === key}
            onClick={() => {
              setPreset(key);
              setRange(period(key));
            }}
          >
            {t(`reports.period.${key}`)}
          </button>
        ))}
      </div>
      <StateView resource={report}>
        {(r) => (
          <>
            <div className="px-print-only">
              <b>{session.organization.name}</b>
              <span>
                {day(r.from)} – {day(r.to)}
              </span>
            </div>
            <section className="px-metrics" aria-label={t('reports.title')}>
              {[
                ['dashboard.invoiced', r.invoiced, t('reports.invoices', { count: r.invoices })],
                ['dashboard.collected', r.collected, t('reports.payments', { count: r.payments })],
                ['reports.net', r.subtotal, t('reports.netHint')],
                ['reports.tax', r.tax, t('reports.taxHint')],
              ].map(([label, amount, hint]) => (
                <div className="px-metric" key={label}>
                  <span>{t(label)}</span>
                  <strong>{money(amount, currency)}</strong>
                  <small>{hint}</small>
                </div>
              ))}
            </section>
            {!r.invoices && !r.payments && <p className="px-muted">{t('reports.empty')}</p>}
            <div className="px-panels">
              <section className="px-card">
                <h2>{t('dashboard.salesChart')}</h2>
                <SalesChart data={{ currency, months: r.months }} />
              </section>
              <section className="px-card">
                <h2>{t('dashboard.receivables')}</h2>
                <p className="px-muted">{t('reports.today')}</p>
                <StateView resource={overview}>
                  {() => (owed ? <Receivables data={owed} /> : <p className="px-muted">{t('dashboard.nothingOwed')}</p>)}
                </StateView>
              </section>
            </div>
            <section className="px-card">
              <h2>{t('reports.byMonth')}</h2>
              <Figures
                caption={t('reports.byMonth')}
                heads={['attendance.month', 'dashboard.invoiced', 'reports.tax', 'dashboard.collected']}
                rows={r.months.map((m) => [m.month, monthName(m.month, 'long'), money(m.invoiced, currency), money(m.tax, currency), money(m.collected, currency)])}
              />
            </section>
            <div className="px-panels">
              <section className="px-card">
                <h2>{t('reports.byCustomer')}</h2>
                <Figures
                  caption={t('reports.byCustomer')}
                  heads={['common.customer', 'reports.count', 'dashboard.invoiced']}
                  rows={r.customers.map((c) => [
                    c.id,
                    has(session, 'customers.view') ? <a href={`/customers/${c.id}`}>{c.name}</a> : c.name,
                    quantity(c.count),
                    money(c.total, currency),
                  ])}
                />
              </section>
              <section className="px-card">
                <h2>{t('reports.byMethod')}</h2>
                <Figures
                  caption={t('reports.byMethod')}
                  heads={['reports.method', 'reports.count', 'dashboard.collected']}
                  rows={r.methods.map((m) => [m.method, methodLabel(m.method), quantity(m.count), money(m.total, currency)])}
                />
              </section>
            </div>
            <section className="px-card">
              <h2>{t('reports.byProduct')}</h2>
              <Figures
                caption={t('reports.byProduct')}
                heads={['quotes.description', 'quotes.quantity', 'reports.net']}
                rows={r.products.map((p) => [p.name, p.name, quantity(p.quantity), money(p.total, currency)])}
              />
            </section>
          </>
        )}
      </StateView>
    </>
  );
}

/** Rows are [key, first cell, ...figures]. */
function Figures({ caption, heads, rows }) {
  if (!rows.length) return <p className="px-muted">{t('reports.noRows')}</p>;
  return (
    <div className="px-table-wrap">
      <table className="px-table">
        <caption className="px-sr">{caption}</caption>
        <thead>
          <tr>
            {heads.map((head, index) => (
              <th key={head} scope="col" className={index ? 'px-num' : undefined}>
                {t(head)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([key, ...cells]) => (
            <tr key={key}>
              {cells.map((cell, index) => (
                <td key={heads[index]} className={index ? 'px-num' : undefined} data-label={t(heads[index])}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
