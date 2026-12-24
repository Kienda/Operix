import React, { useState } from 'react';
import { Archive, PackageCheck, Pencil, Plus, Printer, Search, Send, Trash2 } from 'lucide-react';
import { api, records } from '../api.js';
import { t } from '../i18n.js';
import { currencyDigits, date, day, money, plainNumber, previewTotals, quantity } from '../format.js';
import { navigate } from '../router.js';
import { ConfirmDialog, DefinitionList, Dialog, Field, FormError, PageHeader, Pagination, StateView, StatusBadge, useResource, useToast } from '../ui.jsx';
import { BranchField, CURRENCIES, RecordTable, branchName, defaultBranch } from './common.jsx';
import { unitLabel } from './inventory.jsx';
import { has, post } from './launch-ui.jsx';

const FILTERS = ['', 'DRAFT', 'APPROVED', 'COMPLETED'];
const list = (value) => (Array.isArray(value) ? value : []);
/** Four decimals, as the stock ledger stores them. */
const exact = (value) => Number(value.toFixed(4));
const receivedOf = (order, itemId) =>
  exact(
    list(order.data.receipts)
      .flatMap((receipt) => list(receipt.items))
      .filter((line) => line.itemId === itemId)
      .reduce((sum, line) => sum + Number(line.quantity), 0),
  );
/** Lines may have no price yet; the total then says so instead of being too low. */
function orderTotal({ items, currency }) {
  const lines = list(items);
  if (!currency || !lines.length || lines.some((line) => !line.unitPrice)) return null;
  const totals = previewTotals(lines, '0', currency);
  return totals.valid ? totals.total : null;
}

export default function PurchaseOrders({ session, query = {} }) {
  const readOnly = !!session.subscriptionNotice?.readOnly;
  const may = (permission) => has(session, permission) && !readOnly;
  const [editing, setEditing] = useState(null);
  const [stamp, setStamp] = useState(0);
  const items = useResource(() => (has(session, 'inventory.view') ? api('/inventory/items') : Promise.resolve([])), [stamp], { keep: true });
  const suppliers = useResource(
    () => (has(session, 'suppliers.view') ? records.list('suppliers', { limit: 100 }) : Promise.resolve({ data: [] })),
    [],
  );
  const shared = { session, may, items: items.data ?? [], suppliers: suppliers.data?.data ?? [] };
  const changed = () => setStamp((n) => n + 1);
  return (
    <>
      {query.open ? (
        <Order key={query.open} id={query.open} {...shared} stamp={stamp} onEdit={setEditing} onChanged={changed} />
      ) : (
        <OrderList {...shared} stamp={stamp} onNew={() => setEditing({})} />
      )}
      {editing && (
        <OrderForm
          {...shared}
          order={editing.id ? editing : null}
          onClose={() => setEditing(null)}
          onSaved={(saved) => {
            changed();
            navigate(`/purchase-orders?open=${saved.id}`);
          }}
        />
      )}
    </>
  );
}

function OrderList({ session, may, suppliers, stamp, onNew }) {
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [applied, setApplied] = useState('');
  const [page, setPage] = useState(1);
  const orders = useResource(
    () => records.list('purchase-orders', { page, limit: 25, status: status || undefined, search: applied || undefined }),
    [page, status, applied, stamp],
    { keep: true },
  );
  return (
    <>
      <PageHeader
        title={t('orders.title')}
        description={t('orders.subtitle')}
        actions={
          may('purchase_orders.create') && (
            <button type="button" className="px-btn px-btn-primary" onClick={onNew}>
              <Plus aria-hidden="true" /> {t('orders.new')}
            </button>
          )
        }
      />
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
          {(p) => <input {...p} type="search" maxLength={100} value={search} onChange={(e) => setSearch(e.target.value)} />}
        </Field>
        <button className="px-btn px-btn-secondary">
          <Search aria-hidden="true" /> {t('common.search')}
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
            {t(key ? `order.status.${key}` : 'common.all')}
          </button>
        ))}
      </div>
      <section className="px-card">
        <StateView
          resource={orders}
          isEmpty={(d) => !d.data.length}
          empty={
            applied || status ? (
              <span>{t('common.noMatches')}</span>
            ) : (
              <>
                <b>{t('orders.empty')}</b>
                <span>{t('orders.emptyHint')}</span>
              </>
            )
          }
        >
          {(data) => (
            <>
              <RecordTable
                caption={t('orders.title')}
                href={(r) => `/purchase-orders?open=${r.id}`}
                rows={data.data}
                columns={[
                  {
                    key: 'number',
                    label: t('quotes.number'),
                    render: (r) => (
                      <>
                        <b>{r.number ?? r.name}</b>
                        {r.number && <small className="px-cell-sub">{r.name}</small>}
                      </>
                    ),
                  },
                  { key: 'supplier', label: t('orders.supplier'), render: (r) => suppliers.find((s) => s.id === r.data.supplierId)?.name ?? '—' },
                  { key: 'date', label: t('common.date'), render: (r) => day(r.createdAt) },
                  session.branches?.length > 1 && { key: 'branch', label: t('common.branch'), render: (r) => branchName(session, r.branchId) },
                  { key: 'total', label: t('quotes.total'), className: 'px-num', render: (r) => money(orderTotal(r.data), r.data.currency) },
                  { key: 'status', label: t('common.status'), render: (r) => <StatusBadge module="purchase-orders" status={r.status} /> },
                ].filter(Boolean)}
              />
              <Pagination meta={data.meta} page={page} onPage={setPage} />
            </>
          )}
        </StateView>
      </section>
    </>
  );
}

function Order({ id, session, may, items, suppliers, stamp, onEdit, onChanged }) {
  const toast = useToast();
  const order = useResource(() => records.get('purchase-orders', id), [id, stamp], { keep: true });
  const [dialog, setDialog] = useState('');
  return (
    <StateView resource={order}>
      {(o) => {
        const supplier = suppliers.find((s) => s.id === o.data.supplierId);
        const lines = list(o.data.items).map((line) => ({
          ...line,
          item: items.find((i) => i.id === line.itemId),
          received: receivedOf(o, line.itemId),
        }));
        const total = orderTotal(o.data);
        const receivable = o.status === 'APPROVED' && may('purchase_orders.receive') && may('inventory.receive');
        return (
          <>
            <PageHeader
              eyebrow={<a href="/purchase-orders">{t('orders.title')}</a>}
              title={o.number ? `${o.number} · ${o.name}` : o.name}
              description={<StatusBadge module="purchase-orders" status={o.status} />}
              actions={
                <>
                  <button type="button" className="px-btn px-btn-secondary" onClick={() => window.print()}>
                    <Printer aria-hidden="true" /> {t('quotes.print')}
                  </button>
                  {o.status === 'DRAFT' && may('purchase_orders.create') && (
                    <button type="button" className="px-btn px-btn-secondary" onClick={() => onEdit(o)}>
                      <Pencil aria-hidden="true" /> {t('common.edit')}
                    </button>
                  )}
                  {o.status === 'DRAFT' && may('purchase_orders.send') && (
                    <button type="button" className="px-btn px-btn-primary" disabled={!lines.length} onClick={() => setDialog('send')}>
                      <Send aria-hidden="true" /> {t('orders.send')}
                    </button>
                  )}
                  {receivable && (
                    <button type="button" className="px-btn px-btn-primary" onClick={() => setDialog('receive')}>
                      <PackageCheck aria-hidden="true" /> {t('orders.receive')}
                    </button>
                  )}
                  {o.status === 'DRAFT' && may('purchase_orders.create') && (
                    <button type="button" className="px-btn px-btn-ghost-danger" onClick={() => setDialog('archive')}>
                      <Archive aria-hidden="true" /> {t('orders.archive')}
                    </button>
                  )}
                </>
              }
            />
            <div className="px-print-only">
              <b>{session.organization.name}</b>
              <span>{t('orders.document')}</span>
            </div>
            <div className="px-detail-grid">
              <section className="px-card">
                <h2>{t('quotes.summary')}</h2>
                <DefinitionList
                  items={[
                    [t('orders.supplier'), supplier?.name],
                    [t('common.phone'), supplier?.data.phone],
                    [t('common.branch'), branchName(session, o.branchId)],
                    [t('common.date'), day(o.createdAt)],
                    [t('orders.expected'), o.data.expectedAt && day(o.data.expectedAt)],
                    [t('orders.sentAt'), o.data.sentAt && date(o.data.sentAt)],
                    [t('common.createdBy'), o.related.people[o.createdBy]],
                  ]}
                />
                {o.data.notes && <p className="px-notes">{o.data.notes}</p>}
              </section>
              <section className="px-card">
                <h2>{t('orders.lines')}</h2>
                {lines.length > 0 && (
                  <RecordTable
                    caption={t('orders.lines')}
                    rows={lines.map((line) => ({ ...line, id: line.itemId }))}
                    columns={[
                      {
                        key: 'name',
                        label: t('stock.name'),
                        render: (l) => (
                          <>
                            <b>{l.item?.name ?? t('common.restricted')}</b>
                            <small className="px-cell-sub">{l.item?.code}</small>
                          </>
                        ),
                      },
                      { key: 'ordered', label: t('orders.ordered'), className: 'px-num', render: (l) => `${quantity(l.quantity)} ${unitLabel(l.item?.unit ?? '')}` },
                      { key: 'received', label: t('orders.received'), className: 'px-num', render: (l) => quantity(l.received) },
                      { key: 'price', label: t('stock.cost'), className: 'px-num', render: (l) => money(l.unitPrice, o.data.currency) },
                    ]}
                  />
                )}
                {total && (
                  <div className="px-totals">
                    <span className="px-total">{t('quotes.total')}</span>
                    <b className="px-total">{money(total, o.data.currency)}</b>
                  </div>
                )}
              </section>
            </div>
            {list(o.data.receipts).length > 0 && (
              <section className="px-card">
                <h2>{t('orders.receipts')}</h2>
                <ul className="px-list">
                  {list(o.data.receipts).map((receipt) => (
                    <li key={receipt.idempotencyKey}>
                      <div>
                        <b>{date(receipt.receivedAt)}</b>
                        <span>
                          {list(receipt.items)
                            .map((line) => `${items.find((i) => i.id === line.itemId)?.name ?? '—'}: ${quantity(line.quantity)}`)
                            .join(' · ')}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {dialog === 'send' && (
              <ConfirmDialog
                title={t('orders.sendTitle', { number: o.number ?? o.name })}
                body={t('orders.sendBody')}
                confirmLabel={t('orders.send')}
                onClose={() => setDialog('')}
                onConfirm={async () => {
                  await post(`/purchase-orders/${o.id}/send`, {});
                  toast(t('orders.sent'));
                  onChanged();
                }}
              />
            )}
            {dialog === 'archive' && (
              <ConfirmDialog
                title={t('book.archiveTitle', { name: o.number ?? o.name })}
                body={t('book.archiveBody')}
                confirmLabel={t('orders.archive')}
                danger
                onClose={() => setDialog('')}
                onConfirm={async () => {
                  await records.archive('purchase-orders', o.id);
                  toast(t('book.archived', { name: o.number ?? o.name }));
                  navigate('/purchase-orders');
                }}
              />
            )}
            {dialog === 'receive' && <ReceiveDialog order={o} lines={lines} onClose={() => setDialog('')} onSaved={onChanged} />}
          </>
        );
      }}
    </StateView>
  );
}

function ReceiveDialog({ order, lines, onClose, onSaved }) {
  const toast = useToast();
  const open = lines.map((line) => ({ ...line, left: exact(Number(line.quantity) - line.received) })).filter((line) => line.left > 0);
  const [amounts, setAmounts] = useState(() => Object.fromEntries(open.map((line) => [line.itemId, String(line.left)])));
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (event) => {
    event.preventDefault();
    const items = open.map(({ itemId }) => ({ itemId, quantity: plainNumber(amounts[itemId]) })).filter((line) => line.quantity && Number(line.quantity) !== 0);
    if (!items.length) return setError(t('stock.quantityInvalid'));
    setBusy(true);
    setError('');
    try {
      await post(`/records/purchase-orders/${order.id}/receive`, { idempotencyKey, items });
      toast(t('orders.receivedDone'));
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
    return undefined;
  };
  return (
    <Dialog title={t('orders.receive')} description={t('orders.receiveHint')} onClose={onClose}>
      <form className="px-form" onSubmit={submit}>
        {open.map((line) => (
          <Field
            key={line.itemId}
            label={`${line.item?.name ?? '—'} (${unitLabel(line.item?.unit ?? '')})`}
            hint={t('orders.left', { count: quantity(line.left) })}
          >
            {(p) => (
              <input {...p} inputMode="decimal" maxLength={20} value={amounts[line.itemId]} onChange={(e) => setAmounts((a) => ({ ...a, [line.itemId]: e.target.value }))} />
            )}
          </Field>
        ))}
        {error && <FormError>{error}</FormError>}
        <div className="px-actions">
          <button type="button" className="px-btn px-btn-secondary" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button className="px-btn px-btn-primary" disabled={busy}>
            {t('orders.receive')}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

const line = () => ({ itemId: '', quantity: '', unitPrice: '' });
function OrderForm({ session, items, suppliers, order, onClose, onSaved }) {
  const toast = useToast();
  const d = order?.data ?? {};
  const [form, setForm] = useState({
    name: order?.name ?? '',
    supplierId: d.supplierId ?? '',
    branchId: order?.branchId ?? defaultBranch(session),
    currency: d.currency ?? session.organization.defaultCurrency ?? 'GNF',
    expectedAt: d.expectedAt ?? '',
    notes: d.notes ?? '',
    items: list(d.items).length ? d.items.map((l) => ({ itemId: l.itemId, quantity: l.quantity, unitPrice: l.unitPrice ?? '' })) : [line()],
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e?.target ? e.target.value : e }));
  const setLine = (index, values) => setForm((f) => ({ ...f, items: f.items.map((l, i) => (i === index ? { ...l, ...values } : l)) }));
  // Goods can only be received into the establishment that holds the product.
  const choices = items.filter((i) => i.status === 'ACTIVE' && (i.branchId ?? '') === (form.branchId ?? ''));
  const lines = form.items.map((l) => ({ itemId: l.itemId, quantity: plainNumber(l.quantity), unitPrice: plainNumber(l.unitPrice, form.currency) }));
  const total = orderTotal({ items: lines, currency: form.currency });
  const submit = async (event) => {
    event.preventDefault();
    if (new Set(lines.map((l) => l.itemId)).size !== lines.length) return setError(t('orders.duplicate'));
    if (lines.some((l) => !(Number(l.quantity) > 0))) return setError(t('stock.quantityInvalid'));
    const price = currencyDigits(form.currency) ? /^\d{1,14}(\.\d{1,2})?$/ : /^\d{1,14}$/;
    if (lines.some((l) => l.unitPrice && !price.test(l.unitPrice))) return setError(t('orders.priceInvalid'));
    setBusy(true);
    setError('');
    const data = {
      ...(form.supplierId ? { supplierId: form.supplierId } : order ? { supplierId: null } : {}),
      currency: form.currency,
      expectedAt: form.expectedAt || null,
      notes: form.notes.trim(),
      items: lines.map(({ unitPrice, ...l }) => ({ ...l, ...(unitPrice ? { unitPrice } : {}) })),
    };
    const supplier = suppliers.find((s) => s.id === form.supplierId)?.name;
    const name = form.name.trim() || supplier || t('orders.document');
    try {
      const saved = order
        ? await records.update('purchase-orders', order.id, { name, data })
        : await records.create({ module: 'purchase-orders', type: 'purchase_order', name, ...(form.branchId ? { branchId: form.branchId } : {}), data });
      toast(t('book.saved', { name: saved.number ?? name }));
      onSaved(saved);
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
    return undefined;
  };
  return (
    <Dialog title={order ? t('orders.edit') : t('orders.new')} onClose={onClose} wide>
      <form className="px-form" onSubmit={submit}>
        <div className="px-grid-2">
          <Field
            label={t('orders.supplier')}
            hint={
              !suppliers.length && has(session, 'suppliers.manage') ? (
                <a className="px-link" href="/suppliers">
                  {t('orders.addSupplier')}
                </a>
              ) : undefined
            }
          >
            {(p) => (
              <select {...p} value={form.supplierId} onChange={set('supplierId')}>
                <option value="">{t('common.select')}</option>
                {suppliers
                  .filter((s) => !s.branchId || !form.branchId || s.branchId === form.branchId)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
              </select>
            )}
          </Field>
          <Field label={t('orders.subject')} hint={t('orders.subjectHint')}>
            {(p) => <input {...p} maxLength={200} value={form.name} onChange={set('name')} />}
          </Field>
          {!order && <BranchField session={session} value={form.branchId} onChange={(branchId) => setForm((f) => ({ ...f, branchId, supplierId: '', items: [line()] }))} />}
          <Field label={t('quotes.currency')}>
            {(p) => (
              <select {...p} value={form.currency} onChange={set('currency')}>
                {CURRENCIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            )}
          </Field>
          <Field label={t('orders.expected')}>{(p) => <input {...p} type="date" value={form.expectedAt ?? ''} onChange={set('expectedAt')} />}</Field>
        </div>
        <fieldset className="px-lines">
          <legend>{t('orders.lines')}</legend>
          {!choices.length && (
            <p className="px-muted">
              {t('orders.noProducts')} <a href="/inventory?new=1">{t('stock.new')}</a>
            </p>
          )}
          {form.items.map((row, index) => (
            <div className="px-line" key={index}>
              <Field label={t('stock.name')} required>
                {(p) => (
                  <select
                    {...p}
                    required
                    value={row.itemId}
                    onChange={(e) => {
                      const item = choices.find((i) => i.id === e.target.value);
                      setLine(index, {
                        itemId: e.target.value,
                        unitPrice: item && item.currency === form.currency && Number(item.cost) ? String(item.cost) : '',
                      });
                    }}
                  >
                    <option value="">{t('common.select')}</option>
                    {choices.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.code} — {i.name} ({unitLabel(i.unit)})
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              <Field label={t('quotes.quantity')} required>
                {(p) => <input {...p} required inputMode="decimal" maxLength={20} value={row.quantity} onChange={(e) => setLine(index, { quantity: e.target.value })} />}
              </Field>
              <Field label={t('quotes.unitPrice', { currency: form.currency })}>
                {(p) => <input {...p} inputMode="decimal" maxLength={24} value={row.unitPrice} onChange={(e) => setLine(index, { unitPrice: e.target.value })} />}
              </Field>
              <div className="px-line-total">
                <span>{t('quotes.lineTotal')}</span>
                <b>{money(orderTotal({ items: [lines[index]], currency: form.currency }), form.currency)}</b>
              </div>
              <button
                type="button"
                className="px-icon-btn"
                disabled={form.items.length === 1}
                aria-label={t('quotes.removeLine', { n: index + 1 })}
                onClick={() => setForm((f) => ({ ...f, items: f.items.filter((_, i) => i !== index) }))}
              >
                <Trash2 aria-hidden="true" />
              </button>
            </div>
          ))}
          <button type="button" className="px-btn px-btn-secondary" disabled={form.items.length >= 100} onClick={() => setForm((f) => ({ ...f, items: [...f.items, line()] }))}>
            <Plus aria-hidden="true" /> {t('quotes.addLine')}
          </button>
          <div className="px-totals" aria-live="polite">
            <span className="px-total">{t('quotes.total')}</span>
            <b className="px-total">{money(total, form.currency)}</b>
          </div>
        </fieldset>
        <Field label={t('common.notes')}>{(p) => <textarea {...p} rows={2} maxLength={2000} value={form.notes} onChange={set('notes')} />}</Field>
        {error && <FormError>{error}</FormError>}
        <div className="px-actions">
          <button type="button" className="px-btn px-btn-secondary" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button className="px-btn px-btn-primary" disabled={busy}>
            {t('common.save')}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
