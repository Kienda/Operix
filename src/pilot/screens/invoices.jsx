import React, { useEffect, useState } from 'react';
import { Ban, Download, MessageCircle, Plus, RefreshCw, Search } from 'lucide-react';
import { api } from '../api.js';
import { ct } from '../commercial-i18n.js';
import { t } from '../i18n.js';
import { day, downloadCsv, money, plainNumber, previewTotals, quantity } from '../format.js';
import { Dialog, Field, FormError, Pagination, StateView, StatusBadge, useResource, useToast } from '../ui.jsx';
import { CURRENCIES, CustomerSelect, RecordTable } from './common.jsx';
import { has, post } from './launch-ui.jsx';
import { PaymentDialog, isOwed } from './payments.jsx';

export const canIssue = (session, config) =>
  has(session, 'invoices.create') && has(session, 'invoices.issue') && !config.readOnly;
const FILTERS = ['', 'OPEN', 'OVERDUE', 'PARTIAL', 'PAID', 'CANCELLED'];

/** Every matching row, page by page, for an export that is not cut at the visible page. */
export async function everyRow(path, params) {
  const rows = [];
  for (let page = 1, pages = 1; page <= pages; page += 1) {
    const result = await api(`${path}?${new URLSearchParams({ ...params, page, limit: 100 })}`);
    rows.push(...result.data);
    pages = result.meta.pages;
  }
  return rows;
}
const present = (params) => Object.fromEntries(Object.entries(params).filter(([, value]) => value));

export function InvoiceList({ session, config, query, onNew, onDocument, onChanged }) {
  const toast = useToast();
  const [status, setStatus] = useState(FILTERS.includes(query.status) ? query.status : '');
  const [search, setSearch] = useState(query.search ?? '');
  const [applied, setApplied] = useState(query.search ?? '');
  const [page, setPage] = useState(1);
  const [paying, setPaying] = useState(null);
  const [exporting, setExporting] = useState(false);
  const filters = present({ status, search: applied, customerId: query.customerId });
  const list = useResource(
    () => api(`/finance/invoices?${new URLSearchParams({ ...filters, page, limit: 25 })}`),
    [page, status, applied, query.customerId],
    { keep: true },
  );
  const exportCsv = async () => {
    setExporting(true);
    try {
      downloadCsv(
        t('invoices.file'),
        [
          { label: ct('number'), value: (r) => r.number },
          { label: ct('customer'), value: (r) => r.customerName },
          { label: ct('date'), value: (r) => r.createdAt.slice(0, 10) },
          { label: ct('due'), value: (r) => r.dueAt?.slice(0, 10) },
          { label: ct('currency'), value: (r) => r.currency },
          { label: ct('total'), value: (r) => r.total },
          { label: ct('paid'), value: (r) => r.paid },
          { label: ct('balance'), value: (r) => (r.status === 'CANCELLED' ? '0' : r.outstanding) },
          { label: t('common.status'), value: (r) => t(`invoice.status.${r.overdue ? 'OVERDUE' : r.status}`) },
        ],
        await everyRow('/finance/invoices', filters),
      );
    } catch (error) {
      toast(error.message, 'error');
    } finally {
      setExporting(false);
    }
  };
  return (
    <>
      <form
        className="px-filters"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          setApplied(search.trim());
        }}
      >
        <Field label={t('common.search')}>
          {(p) => (
            <input {...p} type="search" maxLength={100} value={search} placeholder={t('invoices.searchHint')} onChange={(e) => setSearch(e.target.value)} />
          )}
        </Field>
        <button className="px-btn px-btn-secondary">
          <Search aria-hidden="true" /> {t('common.search')}
        </button>
        <button type="button" className="px-btn px-btn-secondary" onClick={exportCsv} disabled={exporting || !list.data?.meta.total}>
          <Download aria-hidden="true" /> {t('common.exportCsv')}
        </button>
        <button type="button" className="px-btn px-btn-secondary" onClick={list.reload}>
          <RefreshCw aria-hidden="true" /> {ct('refresh')}
        </button>
      </form>
      <div className="px-chips" role="group" aria-label={t('common.status')}>
        {FILTERS.map((key) => (
          <button
            key={key || 'ALL'}
            type="button"
            aria-pressed={status === key}
            onClick={() => {
              setPage(1);
              setStatus(key);
            }}
          >
            {t(key ? `invoices.filter.${key}` : 'common.all')}
          </button>
        ))}
        {query.customerId && <a href="/commercial">{t('invoices.allCustomers')}</a>}
      </div>
      <section className="px-card">
        <StateView
          resource={list}
          isEmpty={(d) => !d.data.length}
          empty={
            status || applied ? (
              <span>{t('common.noMatches')}</span>
            ) : (
              <>
                <b>{ct('empty')}</b>
                <span>{t('invoices.emptyHint')}</span>
                {canIssue(session, config) && (
                  <button type="button" className="px-btn px-btn-primary" onClick={onNew}>
                    <Plus aria-hidden="true" /> {t('invoices.first')}
                  </button>
                )}
              </>
            )
          }
        >
          {(data) => (
            <>
              <RecordTable
                caption={ct('invoices')}
                href={(row) => `/commercial?open=${row.id}`}
                rows={data.data}
                columns={[
                  { key: 'number', label: ct('number'), render: (r) => <b>{r.number}</b> },
                  {
                    key: 'customer',
                    label: ct('customer'),
                    render: (r) =>
                      has(session, 'customers.view') ? <a href={`/customers/${r.customerId}`}>{r.customerName ?? '—'}</a> : (r.customerName ?? '—'),
                  },
                  { key: 'date', label: ct('date'), render: (r) => day(r.createdAt) },
                  {
                    key: 'due',
                    label: ct('due'),
                    render: (r) => <span className={r.overdue ? 'px-late' : undefined}>{day(r.dueAt)}</span>,
                  },
                  { key: 'total', label: ct('total'), className: 'px-num', render: (r) => money(r.total, r.currency) },
                  {
                    key: 'balance',
                    label: ct('balance'),
                    className: 'px-num',
                    render: (r) => (r.status === 'CANCELLED' ? '—' : <b>{money(r.outstanding, r.currency)}</b>),
                  },
                  {
                    key: 'status',
                    label: t('common.status'),
                    render: (r) => <StatusBadge module="invoices" status={r.overdue ? 'OVERDUE' : r.status} />,
                  },
                  {
                    key: 'actions',
                    label: t('common.actions'),
                    className: 'px-row-actions',
                    render: (r) =>
                      has(session, 'payments.record') &&
                      !config.readOnly &&
                      isOwed(r) && (
                        <button type="button" className="px-btn px-btn-secondary" onClick={() => setPaying(r)}>
                          {ct('payment')}
                        </button>
                      ),
                  },
                ]}
              />
              <Pagination meta={data.meta} page={page} onPage={setPage} />
            </>
          )}
        </StateView>
      </section>
      {paying && (
        <PaymentDialog
          key={paying.id}
          invoice={paying}
          session={session}
          onClose={() => setPaying(null)}
          onReceipt={onDocument}
          onChanged={() => {
            list.reload();
            onChanged();
          }}
        />
      )}
    </>
  );
}

// ---------------------------------------------------------------- new invoice
const line = () => ({ description: '', quantity: '1', unit: t('invoices.defaultUnit'), unitPrice: '', discount: '0' });
const inDays = (days) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
const TERMS = [0, 15, 30, 60];

export function InvoiceForm({ session, customerId, onClose, onIssued }) {
  const key = `operix.invoice.draft:${session.organization.id}:${session.user.id}`;
  const fresh = () => ({
    requestId: crypto.randomUUID(),
    customerId: customerId ?? '',
    branchId: undefined,
    currency: CURRENCIES.includes(session.organization.defaultCurrency) ? session.organization.defaultCurrency : 'GNF',
    taxRate: '0',
    kind: 'invoice',
    dueAt: inDays(30),
    items: [line()],
  });
  const [body, setBody] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      if (saved?.requestId && Array.isArray(saved.items) && (!customerId || saved.customerId === customerId)) return saved;
    } catch {
      /* no draft, or storage is unavailable */
    }
    return fresh();
  });
  const stock = has(session, 'inventory.view') && has(session, 'inventory.issue');
  const inventory = useResource(() => (stock ? api('/inventory/items') : Promise.resolve([])), [stock]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(body));
    } catch {
      /* storage unavailable */
    }
  }, [key, body]);
  const forget = () => {
    try {
      localStorage.removeItem(key);
    } catch {
      /* storage unavailable */
    }
  };
  const change = (values) => setBody((b) => ({ ...b, ...values }));
  const changeLine = (index, values) =>
    setBody((b) => ({ ...b, items: b.items.map((item, n) => (n === index ? { ...item, ...values } : item)) }));
  const items = body.items.map((item) => ({
    ...item,
    quantity: plainNumber(item.quantity),
    unitPrice: plainNumber(item.unitPrice, body.currency),
    discount: plainNumber(item.discount, body.currency) || '0',
  }));
  const totals = previewTotals(items, plainNumber(body.taxRate), body.currency);
  const products = (inventory.data ?? []).filter((p) => p.status === 'ACTIVE');
  const sellable = products.filter((p) => p.currency === body.currency && (p.branchId ?? null) === (body.branchId ?? null));
  // The same product may be on two lines, so its lines are compared with the stock together.
  const short = products.filter((product) => {
    const asked = items.filter((i) => i.inventoryItemId === product.id).reduce((sum, i) => sum + (Number(i.quantity) || 0), 0);
    return asked > Number(product.quantity) - Number(product.reserved ?? 0);
  });
  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await post('/commercial/invoices', {
        ...body,
        taxRate: plainNumber(body.taxRate),
        dueAt: body.dueAt || undefined,
        branchId: body.branchId ?? undefined,
        items,
      });
      forget();
      onIssued(result);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };
  return (
    <form className="px-card px-form" onSubmit={submit}>
      <div className="px-card-head">
        <h2>{t('invoices.new')}</h2>
        <button
          type="button"
          className="px-link"
          onClick={() => {
            forget();
            setBody(fresh());
            setError('');
          }}
        >
          {t('invoices.startOver')}
        </button>
      </div>
      <p className="px-muted">{ct('draft')}</p>
      <CustomerSelect
        label={ct('customer')}
        value={body.customerId}
        onChange={(id, customer) =>
          setBody((b) => {
            const branchId = customer?.branchId ?? undefined;
            // Stock belongs to one establishment, so a different one empties the product choice.
            const moved = (branchId ?? null) !== (b.branchId ?? null);
            return {
              ...b,
              customerId: id,
              branchId,
              items: moved ? b.items.map((item) => ({ ...item, inventoryItemId: undefined })) : b.items,
            };
          })
        }
        hint={
          has(session, 'customers.create') && (
            <a className="px-link" href="/customers?new=1">
              {t('customers.new')}
            </a>
          )
        }
      />
      <div className="px-grid-2">
        <Field label={ct('currency')}>
          {(p) => (
            <select
              {...p}
              value={body.currency}
              onChange={(e) =>
                change({ currency: e.target.value, items: body.items.map((item) => ({ ...item, inventoryItemId: undefined })) })
              }
            >
              {CURRENCIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          )}
        </Field>
        <Field label={ct('kind')}>
          {(p) => (
            <select {...p} value={body.kind} onChange={(e) => change({ kind: e.target.value })}>
              <option value="invoice">{ct('invoice')}</option>
              <option value="shipping_invoice">{ct('shipping')}</option>
            </select>
          )}
        </Field>
        <div>
          <Field label={ct('due')}>
            {(p) => <input {...p} type="date" value={body.dueAt ?? ''} onChange={(e) => change({ dueAt: e.target.value })} />}
          </Field>
          <div className="px-chips" role="group" aria-label={ct('due')}>
            {TERMS.map((days) => (
              <button key={days} type="button" aria-pressed={body.dueAt === inDays(days)} onClick={() => change({ dueAt: inDays(days) })}>
                {days ? t('invoices.inDays', { days }) : t('invoices.onReceipt')}
              </button>
            ))}
          </div>
        </div>
        <div>
          <Field label={ct('tax')}>
            {(p) => <input {...p} required inputMode="decimal" maxLength={6} value={body.taxRate} onChange={(e) => change({ taxRate: e.target.value })} />}
          </Field>
          <div className="px-chips" role="group" aria-label={ct('tax')}>
            {['0', '18'].map((rate) => (
              <button key={rate} type="button" aria-pressed={plainNumber(body.taxRate) === rate} onClick={() => change({ taxRate: rate })}>
                {rate === '0' ? t('invoices.noTax') : t('invoices.vat', { rate })}
              </button>
            ))}
          </div>
        </div>
      </div>
      <fieldset className="px-lines">
        <legend>{t('quotes.lines')}</legend>
        {body.items.map((item, index) => (
          <div className="px-sale-line" key={index}>
            {stock && sellable.length > 0 && (
              <Field label={ct('stockProduct')}>
                {(p) => (
                  <select
                    {...p}
                    value={item.inventoryItemId ?? ''}
                    onChange={(e) => {
                      const product = sellable.find((x) => x.id === e.target.value);
                      changeLine(
                        index,
                        product
                          ? { inventoryItemId: product.id, description: product.name, unit: product.unit, unitPrice: product.salePrice ?? '' }
                          : { inventoryItemId: undefined },
                      );
                    }}
                  >
                    <option value="">{ct('noStock')}</option>
                    {sellable.map((product) => (
                      <option key={product.id} value={product.id}>
                        {product.code} — {product.name} ({quantity(product.quantity)} {product.unit})
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            )}
            <div className="px-line">
              <Field label={ct('description')}>
                {(p) => <input {...p} required maxLength={300} value={item.description} onChange={(e) => changeLine(index, { description: e.target.value })} />}
              </Field>
              <Field label={ct('quantity')}>
                {(p) => <input {...p} required inputMode="decimal" maxLength={20} value={item.quantity} onChange={(e) => changeLine(index, { quantity: e.target.value })} />}
              </Field>
              <Field label={ct('unit')}>
                {(p) => (
                  <input
                    {...p}
                    required
                    maxLength={30}
                    value={item.unit}
                    readOnly={!!item.inventoryItemId}
                    onChange={(e) => changeLine(index, { unit: e.target.value })}
                  />
                )}
              </Field>
              <Field label={ct('price')}>
                {(p) => <input {...p} required inputMode="decimal" maxLength={24} value={item.unitPrice} onChange={(e) => changeLine(index, { unitPrice: e.target.value })} />}
              </Field>
              <Field label={ct('discount')}>
                {(p) => <input {...p} inputMode="decimal" maxLength={24} value={item.discount} onChange={(e) => changeLine(index, { discount: e.target.value })} />}
              </Field>
              <div className="px-line-total">
                <span>{t('quotes.lineTotal')}</span>
                <b>{totals.lines[index] == null ? '—' : money(totals.lines[index], body.currency)}</b>
              </div>
              <button
                type="button"
                className="px-icon-btn"
                aria-label={t('quotes.removeLine', { n: index + 1 })}
                title={ct('remove')}
                disabled={body.items.length === 1}
                onClick={() => change({ items: body.items.filter((_, n) => n !== index) })}
              >
                <Ban aria-hidden="true" />
              </button>
            </div>
          </div>
        ))}
        <button type="button" className="px-btn px-btn-secondary" disabled={body.items.length >= 100} onClick={() => change({ items: [...body.items, line()] })}>
          <Plus aria-hidden="true" /> {ct('add')}
        </button>
        {short.map((product) => (
          <p key={product.id} className="px-late" role="status">
            {t('invoices.shortStock', { name: product.name, count: `${quantity(product.quantity)} ${product.unit}` })}
          </p>
        ))}
        <div className="px-totals" aria-live="polite">
          <span>{t('quotes.subtotal')}</span>
          <b>{totals.valid ? money(totals.subtotal, body.currency) : '—'}</b>
          <span>{t('quotes.tax', { rate: body.taxRate || 0 })}</span>
          <b>{totals.valid ? money(totals.tax, body.currency) : '—'}</b>
          <span className="px-total">{ct('total')}</span>
          <b className="px-total">{totals.valid ? money(totals.total, body.currency) : '—'}</b>
        </div>
      </fieldset>
      {inventory.error && <FormError>{inventory.error.message}</FormError>}
      {error && <FormError>{error}</FormError>}
      <div className="px-actions">
        <button type="button" className="px-btn px-btn-secondary" onClick={onClose}>
          {t('common.cancel')}
        </button>
        <button className="px-btn px-btn-primary" disabled={busy || !body.customerId}>
          {busy ? ct('loading') : ct('create')}
        </button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------- message to the customer
/** Guinean mobile numbers are typed without the country code; WhatsApp needs it. */
export function whatsappNumber(phone) {
  const digits = String(phone ?? '').replace(/\D/g, '').replace(/^00/, '');
  return /^6\d{8}$/.test(digits) ? `224${digits}` : digits.length >= 10 ? digits : '';
}

/**
 * Prepares the text; the person sends it from their own WhatsApp or e-mail. A secure
 * link is added only when asked, because anyone who receives it can open the document.
 */
export function MessageDialog({ document: d, invoiceId, session, onClose }) {
  const late = d.status !== 'PAID' && d.dueAt && d.dueAt.slice(0, 10) < new Date().toISOString().slice(0, 10) && Number(d.outstanding) > 0;
  const [text, setText] = useState(() =>
    [
      t(late ? 'message.late' : Number(d.outstanding) > 0 ? 'message.invoice' : 'message.paid', {
        name: d.customer?.name ?? '',
        number: d.number,
        amount: money(Number(d.outstanding) > 0 ? d.outstanding : d.total, d.currency),
        due: day(d.dueAt),
      }),
      Number(d.outstanding) > 0 && d.brand.paymentInstructions,
      d.brand.company,
    ]
      .filter(Boolean)
      .join('\n\n'),
  );
  const [linked, setLinked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const toast = useToast();
  const addLink = async () => {
    setBusy(true);
    setError('');
    try {
      const share = await post('/commercial/shares', { kind: 'invoice', resourceId: invoiceId, visibility: 'LINK', expiresHours: 168 });
      setText((value) => `${value}\n\n${t('message.link')} ${share.shareUrl}`);
      setLinked(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  const subject = `${d.title} ${d.number}`;
  return (
    <Dialog title={t(late ? 'message.remind' : 'message.title')} description={t('message.hint')} onClose={onClose}>
      <div className="px-form">
        <Field label={t('message.text')}>
          {(p) => <textarea {...p} data-autofocus rows={9} maxLength={3000} value={text} onChange={(e) => setText(e.target.value)} />}
        </Field>
        {has(session, 'documents.share') && !linked && (
          <button type="button" className="px-btn px-btn-secondary" disabled={busy} onClick={addLink}>
            {t('message.addLink')}
          </button>
        )}
        {linked && <p className="px-muted">{t('message.linkHint')}</p>}
        {error && <FormError>{error}</FormError>}
        <div className="px-actions">
          <button
            type="button"
            className="px-btn px-btn-secondary"
            onClick={() =>
              navigator.clipboard.writeText(text).then(
                () => toast(t('message.copied')),
                () => setError(t('message.copyFailed')),
              )
            }
          >
            {t('message.copy')}
          </button>
          <a className="px-btn px-btn-secondary" href={`mailto:${encodeURIComponent(d.customer?.email ?? '')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`}>
            {t('message.email')}
          </a>
          <a
            className="px-btn px-btn-primary"
            target="_blank"
            rel="noopener noreferrer"
            href={`https://wa.me/${whatsappNumber(d.customer?.phone)}?text=${encodeURIComponent(text)}`}
          >
            <MessageCircle aria-hidden="true" /> WhatsApp
          </a>
        </div>
      </div>
    </Dialog>
  );
}
