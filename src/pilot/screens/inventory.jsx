import React, { useState } from 'react';
import { Download, History, Pencil, Plus, Warehouse } from 'lucide-react';
import { api } from '../api.js';
import { lt } from '../launch-i18n.js';
import { t } from '../i18n.js';
import { currencyDigits, date, downloadCsv, money, plainNumber, quantity } from '../format.js';
import { Dialog, Field, FormError, PageHeader, StateView, useResource, useToast } from '../ui.jsx';
import { BranchField, CURRENCIES, RecordTable, branchName, defaultBranch } from './common.jsx';
import { has, post } from './launch-ui.jsx';

/** Units are stored as typed; the usual ones are shown in the reader's language. */
export const unitLabel = (unit) => {
  const key = `unit.${unit}`;
  const text = t(key);
  return text === key ? unit : text;
};
const UNITS = ['piece', 'kg', 'litre', 'm', 'm²', 'm³', 'carton', 'bag', 'tonne', 'pallet', 'package', 'hour'];
const isLow = (item) => item.status === 'ACTIVE' && Number(item.minimumStock) > 0 && Number(item.quantity) <= Number(item.minimumStock);
const plain = (text) => String(text ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const patch = (path, body) => api(path, { method: 'PATCH', body });

/** Movement kinds a person may post, each with the permission the API checks. */
const MOVEMENTS = [
  ['PURCHASE_RECEIPT', 'inventory.receive'],
  ['INITIAL', 'inventory.receive'],
  ['ISSUE', 'inventory.issue'],
  ['RETURN', 'inventory.return'],
  ['ADJUSTMENT', 'inventory.adjust'],
  ['DAMAGE', 'inventory.adjust'],
  ['EXPIRATION', 'inventory.adjust'],
  ['WASTE', 'waste.report'],
];
const INCOMING = ['INITIAL', 'PURCHASE_RECEIPT', 'RETURN', 'ADJUSTMENT'];
const movementsFor = (session, item) =>
  MOVEMENTS.filter(([type, permission]) => has(session, permission) && (type !== 'INITIAL' || !Number(item.quantity)));

export default function Inventory({ session, query = {} }) {
  const items = useResource(() => api('/inventory/items'), [], { keep: true });
  const readOnly = !!session.subscriptionNotice?.readOnly;
  const manage = has(session, 'inventory.receive') && !readOnly;
  const costs = has(session, 'inventory.view_costs');
  const [search, setSearch] = useState(query.search ?? '');
  const [filter, setFilter] = useState(query.low === '1' ? 'low' : 'active');
  const [dialog, setDialog] = useState(query.new === '1' && manage ? { kind: 'edit' } : null);
  const close = () => setDialog(null);
  const all = items.data ?? [];
  const counts = { active: all.filter((i) => i.status === 'ACTIVE').length, low: all.filter(isLow).length };
  counts.inactive = all.length - counts.active;
  const wanted = plain(search.trim());
  const rows = all.filter(
    (item) =>
      (filter === 'low' ? isLow(item) : (item.status === 'ACTIVE') === (filter === 'active')) &&
      (!wanted || [item.code, item.name, item.category].some((text) => plain(text).includes(wanted))),
  );
  // Rounded for display only: the ledger keeps the exact figures.
  const value = Object.entries(
    all.reduce((sums, i) => ({ ...sums, [i.currency]: (sums[i.currency] ?? 0) + Number(i.quantity) * Number(i.cost ?? 0) }), {}),
  ).filter(([, sum]) => sum > 0);
  return (
    <>
      <PageHeader
        title={lt('inventory')}
        description={t('stock.subtitle')}
        actions={
          manage && (
            <button type="button" className="px-btn px-btn-primary" onClick={() => setDialog({ kind: 'edit' })}>
              <Plus aria-hidden="true" /> {t('stock.new')}
            </button>
          )
        }
      />
      {costs && value.length > 0 && (
        <div className="px-metrics">
          {value.map(([currency, sum]) => (
            <div className="px-metric" key={currency}>
              <span>{t('stock.value')}</span>
              <strong>{money(sum.toFixed(currencyDigits(currency)), currency)}</strong>
            </div>
          ))}
        </div>
      )}
      <div className="px-filters">
        <Field label={t('common.search')}>
          {(p) => <input {...p} type="search" maxLength={100} value={search} placeholder={t('stock.searchHint')} onChange={(e) => setSearch(e.target.value)} />}
        </Field>
        <button
          type="button"
          className="px-btn px-btn-secondary"
          disabled={!rows.length}
          onClick={() =>
            downloadCsv(
              t('stock.file'),
              [
                { label: t('stock.code'), value: (i) => i.code },
                { label: t('stock.name'), value: (i) => i.name },
                { label: t('stock.category'), value: (i) => i.category },
                { label: t('stock.quantity'), value: (i) => i.quantity },
                { label: t('stock.unit'), value: (i) => unitLabel(i.unit) },
                { label: t('stock.minimum'), value: (i) => i.minimumStock },
                { label: t('quotes.currency'), value: (i) => i.currency },
                { label: t('stock.salePrice'), value: (i) => i.salePrice },
                costs && { label: t('stock.cost'), value: (i) => i.cost },
                { label: t('common.branch'), value: (i) => branchName(session, i.branchId) },
              ].filter(Boolean),
              rows,
            )
          }
        >
          <Download aria-hidden="true" /> {t('common.exportCsv')}
        </button>
      </div>
      <div className="px-chips" role="group" aria-label={t('common.status')}>
        {['active', 'low', 'inactive']
          .filter((key) => key !== 'inactive' || counts.inactive > 0)
          .map((key) => (
            <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>
              {t(`stock.filter.${key}`)} ({counts[key]})
            </button>
          ))}
      </div>
      <section className="px-card">
        <StateView
          resource={items}
          isEmpty={() => !rows.length}
          empty={
            all.length ? (
              <span>{t(filter === 'low' && !wanted ? 'stock.noneLow' : 'common.noMatches')}</span>
            ) : (
              <>
                <b>{t('stock.empty')}</b>
                <span>{t('stock.emptyHint')}</span>
                {manage && (
                  <button type="button" className="px-btn px-btn-primary" onClick={() => setDialog({ kind: 'edit' })}>
                    <Plus aria-hidden="true" /> {t('stock.first')}
                  </button>
                )}
              </>
            )
          }
        >
          {() => (
            <RecordTable
              caption={lt('inventory')}
              rows={rows}
              columns={[
                {
                  key: 'name',
                  label: t('stock.name'),
                  render: (i) => (
                    <>
                      <b>{i.name}</b>
                      <small className="px-cell-sub">{[i.code, i.category].filter(Boolean).join(' · ')}</small>
                    </>
                  ),
                },
                {
                  key: 'quantity',
                  label: t('stock.quantity'),
                  className: 'px-num',
                  render: (i) => (
                    <>
                      <b>
                        {quantity(i.quantity)} {unitLabel(i.unit)}
                      </b>
                      {isLow(i) && <span className="px-badge px-badge-amber">{t('stock.low')}</span>}
                    </>
                  ),
                },
                { key: 'price', label: t('stock.salePrice'), className: 'px-num', render: (i) => money(i.salePrice, i.currency) },
                costs && { key: 'cost', label: t('stock.cost'), className: 'px-num', render: (i) => money(i.cost, i.currency) },
                session.branches?.length > 1 && { key: 'branch', label: t('common.branch'), render: (i) => branchName(session, i.branchId) },
                {
                  key: 'actions',
                  label: t('common.actions'),
                  className: 'px-row-actions',
                  render: (i) => (
                    <>
                      {!readOnly && i.status === 'ACTIVE' && movementsFor(session, i).length > 0 && (
                        <button type="button" className="px-btn px-btn-secondary" onClick={() => setDialog({ kind: 'move', item: i })}>
                          <Warehouse aria-hidden="true" /> {t('stock.move')}
                        </button>
                      )}
                      <button
                        type="button"
                        className="px-icon-btn"
                        title={t('stock.history')}
                        aria-label={t('stock.historyOf', { name: i.name })}
                        onClick={() => setDialog({ kind: 'history', item: i })}
                      >
                        <History aria-hidden="true" />
                      </button>
                      {manage && (
                        <button
                          type="button"
                          className="px-icon-btn"
                          title={t('common.edit')}
                          aria-label={t('stock.editOf', { name: i.name })}
                          onClick={() => setDialog({ kind: 'edit', item: i })}
                        >
                          <Pencil aria-hidden="true" />
                        </button>
                      )}
                    </>
                  ),
                },
              ].filter(Boolean)}
            />
          )}
        </StateView>
      </section>
      {dialog?.kind === 'edit' && <ItemDialog session={session} item={dialog.item} onClose={close} onSaved={items.reload} />}
      {dialog?.kind === 'move' && <MovementDialog session={session} item={dialog.item} onClose={close} onSaved={items.reload} />}
      {dialog?.kind === 'history' && <HistoryDialog session={session} item={dialog.item} onClose={close} />}
    </>
  );
}

function ItemDialog({ session, item, onClose, onSaved }) {
  const toast = useToast();
  const costs = has(session, 'inventory.view_costs');
  const [form, setForm] = useState({
    code: item?.code ?? '',
    name: item?.name ?? '',
    category: item?.category ?? '',
    unit: item?.unit ?? 'piece',
    currency: item?.currency ?? session.organization.defaultCurrency ?? 'GNF',
    branchId: item?.branchId ?? defaultBranch(session),
    cost: item ? String(item.cost ?? '') : '',
    salePrice: item?.salePrice ?? '',
    minimumStock: item ? String(item.minimumStock) : '',
    opening: '',
    active: (item?.status ?? 'ACTIVE') === 'ACTIVE',
  });
  // Kept between attempts: if only the opening stock fails, retrying must not create a second product.
  const [created, setCreated] = useState(null);
  const [openingKey] = useState(() => crypto.randomUUID());
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e?.target ? e.target.value : e }));
  const amount = (key) => plainNumber(form[key], form.currency);
  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    const common = {
      name: form.name.trim(),
      category: form.category.trim() || t('stock.defaultCategory'),
      minimumStock: plainNumber(form.minimumStock) || '0',
      ...(form.salePrice === '' ? {} : { salePrice: amount('salePrice') }),
      ...(costs ? { cost: amount('cost') || '0' } : {}),
    };
    try {
      if (item) await patch(`/inventory/items/${item.id}`, { ...common, status: form.active ? 'ACTIVE' : 'INACTIVE' });
      else {
        const saved =
          created ??
          (await post('/inventory/items', {
            ...common,
            code: form.code.trim(),
            unit: form.unit.trim(),
            currency: form.currency,
            branchId: form.branchId || undefined,
          }));
        setCreated(saved);
        const opening = plainNumber(form.opening);
        if (Number(opening) > 0)
          await post(`/inventory/items/${saved.id}/movements`, { type: 'INITIAL', quantity: opening, idempotencyKey: openingKey });
      }
      toast(t('stock.saved', { name: form.name.trim() }));
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
      onSaved();
    }
  };
  const locked = !!item || !!created;
  return (
    <Dialog title={item ? t('stock.edit') : t('stock.new')} description={item ? `${item.code} · ${unitLabel(item.unit)}` : undefined} onClose={onClose} wide>
      <form className="px-form" onSubmit={submit}>
        <div className="px-grid-2">
          <Field label={t('stock.name')} required>
            {(p) => <input {...p} data-autofocus required maxLength={200} value={form.name} onChange={set('name')} />}
          </Field>
          {!item && (
            <Field label={t('stock.code')} required hint={t('stock.codeHint')}>
              {(p) => <input {...p} required maxLength={60} disabled={locked} value={form.code} onChange={set('code')} />}
            </Field>
          )}
          <Field label={t('stock.category')}>
            {(p) => <input {...p} maxLength={100} value={form.category} onChange={set('category')} />}
          </Field>
          {!item && (
            <>
              <Field label={t('stock.unit')} required>
                {(p) => (
                  <select {...p} required disabled={locked} value={form.unit} onChange={set('unit')}>
                    {UNITS.map((unit) => (
                      <option key={unit} value={unit}>
                        {unitLabel(unit)}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              <Field label={t('quotes.currency')} required>
                {(p) => (
                  <select {...p} required disabled={locked} value={form.currency} onChange={set('currency')}>
                    {CURRENCIES.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                )}
              </Field>
              <BranchField session={session} value={form.branchId} onChange={set('branchId')} disabled={locked} />
            </>
          )}
          <Field label={t('stock.salePrice')} hint={t('stock.salePriceHint')}>
            {(p) => <input {...p} inputMode="decimal" maxLength={24} value={form.salePrice} onChange={set('salePrice')} />}
          </Field>
          {costs && (
            <Field label={t('stock.cost')}>
              {(p) => <input {...p} inputMode="decimal" maxLength={24} value={form.cost} onChange={set('cost')} />}
            </Field>
          )}
          <Field label={t('stock.minimum')} hint={t('stock.minimumHint')}>
            {(p) => <input {...p} inputMode="decimal" maxLength={20} value={form.minimumStock} onChange={set('minimumStock')} />}
          </Field>
          {!item && (
            <Field label={t('stock.opening')} hint={t('stock.openingHint')}>
              {(p) => <input {...p} inputMode="decimal" maxLength={20} value={form.opening} onChange={set('opening')} />}
            </Field>
          )}
        </div>
        {item && (
          <fieldset className="px-checks">
            <legend>{t('common.status')}</legend>
            <label>
              <input type="checkbox" checked={form.active} onChange={(e) => setForm((f) => ({ ...f, active: e.target.checked }))} />
              {t('stock.active')}
            </label>
          </fieldset>
        )}
        {created && error && <p className="px-muted">{t('stock.createdNoOpening')}</p>}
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

function MovementDialog({ session, item, onClose, onSaved }) {
  const toast = useToast();
  const types = movementsFor(session, item);
  const [type, setType] = useState(types[0][0]);
  const [amount, setAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const count = type === 'ADJUSTMENT';
  const typed = Number(plainNumber(amount));
  const valid = amount.trim() !== '' && Number.isFinite(typed) && typed >= 0;
  // A stock count is entered as counted; only the difference is posted. Four decimals, as stored.
  const change = count ? Number((typed - Number(item.quantity)).toFixed(4)) : INCOMING.includes(type) ? typed : -typed;
  const after = Number((Number(item.quantity) + change).toFixed(4));
  const submit = async (event) => {
    event.preventDefault();
    if (!valid || !change) return setError(t(count && valid ? 'stock.countSame' : 'stock.quantityInvalid'));
    setBusy(true);
    setError('');
    try {
      await post(`/inventory/items/${item.id}/movements`, {
        type,
        quantity: count ? String(change) : plainNumber(amount),
        idempotencyKey,
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      });
      toast(t('stock.moved', { name: item.name }));
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
    return undefined;
  };
  return (
    <Dialog
      title={t('stock.moveTitle', { name: item.name })}
      description={t('stock.inStock', { count: `${quantity(item.quantity)} ${unitLabel(item.unit)}` })}
      onClose={onClose}
    >
      <form className="px-form" onSubmit={submit}>
        <Field label={t('stock.moveType')} hint={t(`movementHint.${type}`)}>
          {(p) => (
            <select {...p} value={type} onChange={(e) => setType(e.target.value)}>
              {types.map(([key]) => (
                <option key={key} value={key}>
                  {t(`movement.${key}`)}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label={`${t(count ? 'stock.counted' : 'stock.quantity')} (${unitLabel(item.unit)})`} required>
          {(p) => <input {...p} data-autofocus required inputMode="decimal" maxLength={20} value={amount} onChange={(e) => setAmount(e.target.value)} />}
        </Field>
        <Field label={t('common.notes')} required={count} hint={count ? t('stock.reasonHint') : undefined}>
          {(p) => <input {...p} required={count} minLength={count ? 10 : undefined} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />}
        </Field>
        {valid && change !== 0 && (
          <p className={after < 0 ? 'px-late' : 'px-muted'} role="status">
            {t('stock.after', { count: `${quantity(after)} ${unitLabel(item.unit)}` })}
          </p>
        )}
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

const SOURCES = {
  invoice: { permission: 'invoices.view', label: 'find.invoice', href: (id) => `/commercial?open=${id}` },
  'purchase-order': { permission: 'purchase_orders.view', label: 'stock.fromOrder', href: (id) => `/purchase-orders?open=${id}` },
  project: { permission: 'projects.view', label: 'tasks.project', href: (id) => `/projects/${id}` },
};
function HistoryDialog({ session, item, onClose }) {
  const movements = useResource(() => api(`/inventory/items/${item.id}/movements`), [item.id]);
  return (
    <Dialog title={t('stock.historyOf', { name: item.name })} description={t('stock.historyHint')} onClose={onClose} wide>
      <StateView resource={movements} isEmpty={(rows) => !rows.length} empty={<span>{t('stock.noHistory')}</span>}>
        {(rows) => (
          <ul className="px-list">
            {rows.map((m) => {
              const incoming = INCOMING.includes(m.type);
              const source = SOURCES[m.referenceType];
              return (
                <li key={m.id}>
                  <div>
                    <b>{t(`movement.${m.type}`)}</b>
                    <span>
                      {date(m.createdAt)}
                      {/* Notes on invoice movements are written by the system, in English. */}
                      {m.notes && m.referenceType !== 'invoice' ? ` · ${m.notes}` : ''}
                    </span>
                    {source && has(session, source.permission) && <a href={source.href(m.referenceId)}>{t(source.label)}</a>}
                  </div>
                  <div className="px-num">
                    <b>
                      {incoming ? (Number(m.quantity) > 0 ? '+' : '') : '−'}
                      {quantity(m.quantity)} {unitLabel(item.unit)}
                    </b>
                    <span>{t('stock.balance', { count: quantity(m.balanceAfter) })}</span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </StateView>
    </Dialog>
  );
}
