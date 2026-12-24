import React, { useState } from 'react';
import { Download, Search } from 'lucide-react';
import { api } from '../api.js';
import { ct } from '../commercial-i18n.js';
import { t } from '../i18n.js';
import { day, downloadCsv, money, plainNumber } from '../format.js';
import { ConfirmDialog, Dialog, Field, FormError, Notice, Pagination, StateView, StatusBadge, useResource, useToast } from '../ui.jsx';
import { RecordTable } from './common.jsx';
import { PAYMENT_METHODS, methodLabel } from './document-preview.jsx';
import { everyRow } from './invoices.jsx';
import { has, post } from './launch-ui.jsx';

export const isOwed = (invoice) => Number(invoice.outstanding) > 0 && !['PAID', 'CANCELLED'].includes(invoice.status);

/** Short enough to read out and search for; it is also printed on the receipt. */
const paymentNumber = () => {
  const letters = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
  const random = [...crypto.getRandomValues(new Uint32Array(6))].map((n) => letters[n % letters.length]).join('');
  return `PAY-${new Date().toISOString().slice(2, 10).replaceAll('-', '')}-${random}`;
};
export async function openReceipt(paymentId) {
  const receipt = await api(`/finance/payments/${paymentId}/receipt`);
  if (!receipt.document) throw new Error(t('payments.noReceipt'));
  return { ...receipt.document, shareKind: 'payment_receipt', shareResourceId: paymentId };
}

/** Records money received for one invoice, then lets an authorized person confirm it. */
export function PaymentDialog({ invoice, session, onClose, onChanged, onReceipt }) {
  const [now] = useState(() => new Date().toISOString());
  const [body, setBody] = useState({
    amount: String(invoice.outstanding),
    method: 'Cash',
    reference: '',
    number: paymentNumber(),
    received: now.slice(0, 10),
  });
  const [payment, setPayment] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setBody((b) => ({ ...b, [key]: e.target.value }));
  const amount = plainNumber(body.amount, invoice.currency);
  const tooMuch = Number(amount) > Number(invoice.outstanding);
  const run = async (task) => {
    setBusy(true);
    setError('');
    try {
      await task();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  const record = (event) => {
    event.preventDefault();
    run(async () => {
      setPayment(
        await post('/finance/payments', {
          amount,
          method: body.method,
          reference: body.reference.trim(),
          number: body.number,
          receivedAt: body.received === now.slice(0, 10) ? now : `${body.received}T12:00:00.000Z`,
          currency: invoice.currency,
          customerId: invoice.customerId,
          branchId: invoice.branchId ?? undefined,
          allocations: [{ invoiceId: invoice.id, amount }],
        }),
      );
      onChanged();
    });
  };
  const receipt = has(session, 'receipts.view');
  return (
    <Dialog
      title={t('payments.recordFor', { number: invoice.number })}
      description={[invoice.customerName, `${ct('balance')}: ${money(invoice.outstanding, invoice.currency)}`].filter(Boolean).join(' · ')}
      onClose={onClose}
    >
      {!payment ? (
        <form className="px-form" onSubmit={record}>
          <div className="px-grid-2">
            <Field label={ct('amount')} error={tooMuch ? t('payments.tooMuch') : undefined}>
              {(p) => <input {...p} data-autofocus required inputMode="decimal" maxLength={24} value={body.amount} onChange={set('amount')} />}
            </Field>
            <Field label={t('payments.receivedOn')}>
              {(p) => <input {...p} type="date" required max={now.slice(0, 10)} value={body.received} onChange={set('received')} />}
            </Field>
            <Field label={ct('method')}>
              {(p) => (
                <select {...p} value={body.method} onChange={set('method')}>
                  {PAYMENT_METHODS.map((method) => (
                    <option key={method} value={method}>
                      {methodLabel(method)}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label={ct('reference')} hint={t('payments.referenceHint')}>
              {(p) => <input {...p} maxLength={200} value={body.reference} onChange={set('reference')} />}
            </Field>
          </div>
          <p className="px-muted">{ct('manual')}</p>
          {error && <FormError>{error}</FormError>}
          <div className="px-actions">
            <button type="button" className="px-btn px-btn-secondary" onClick={onClose}>
              {t('common.cancel')}
            </button>
            <button className="px-btn px-btn-primary" disabled={busy || tooMuch}>
              {ct('payment')}
            </button>
          </div>
        </form>
      ) : (
        <div className="px-form">
          <Notice tone={payment.status === 'VERIFIED' ? 'success' : 'info'}>
            {payment.status === 'VERIFIED'
              ? t('payments.confirmed', { amount: money(payment.amount, payment.currency) })
              : t(has(session, 'payments.verify') ? 'payments.checkThenConfirm' : 'payments.waiting')}
          </Notice>
          {error && <FormError>{error}</FormError>}
          <div className="px-actions">
            {payment.status !== 'VERIFIED' && has(session, 'payments.verify') && (
              <button
                type="button"
                className="px-btn px-btn-primary"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    setPayment(await post(`/finance/payments/${payment.id}/verify`));
                    onChanged();
                  })
                }
              >
                {ct('verify')}
              </button>
            )}
            {payment.status === 'VERIFIED' && receipt && (
              <button
                type="button"
                className="px-btn px-btn-primary"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    const document = await openReceipt(payment.id);
                    onClose();
                    onReceipt(document);
                  })
                }
              >
                {ct('receipt')}
              </button>
            )}
          </div>
        </div>
      )}
    </Dialog>
  );
}

const FILTERS = ['', 'PENDING_VERIFICATION', 'VERIFIED'];
export function PaymentList({ session, config, query, onDocument, onChanged }) {
  const toast = useToast();
  const [status, setStatus] = useState(FILTERS.includes(query.status) ? query.status : '');
  const [search, setSearch] = useState(query.search ?? '');
  const [applied, setApplied] = useState(query.search ?? '');
  const [page, setPage] = useState(1);
  const [confirming, setConfirming] = useState(null);
  const filters = Object.fromEntries(
    Object.entries({ status, search: applied, customerId: query.customerId }).filter(([, value]) => value),
  );
  const list = useResource(
    () => api(`/finance/payments?${new URLSearchParams({ ...filters, page, limit: 25 })}`),
    [page, status, applied, query.customerId],
    { keep: true },
  );
  const attempt = (task) => task().catch((error) => toast(error.message, 'error'));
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
            <input {...p} type="search" maxLength={100} value={search} placeholder={t('payments.searchHint')} onChange={(e) => setSearch(e.target.value)} />
          )}
        </Field>
        <button className="px-btn px-btn-secondary">
          <Search aria-hidden="true" /> {t('common.search')}
        </button>
        <button
          type="button"
          className="px-btn px-btn-secondary"
          disabled={!list.data?.meta.total}
          onClick={() =>
            attempt(async () =>
              downloadCsv(
                t('payments.file'),
                [
                  { label: ct('number'), value: (r) => r.number },
                  { label: ct('customer'), value: (r) => r.customerName },
                  { label: ct('invoices'), value: (r) => r.invoices.join(' ') },
                  { label: t('payments.receivedOn'), value: (r) => r.receivedAt.slice(0, 10) },
                  { label: ct('method'), value: (r) => methodLabel(r.method) },
                  { label: ct('reference'), value: (r) => r.reference },
                  { label: ct('currency'), value: (r) => r.currency },
                  { label: ct('amount'), value: (r) => r.amount },
                  { label: t('common.status'), value: (r) => t(`payment.status.${r.status}`) },
                ],
                await everyRow('/finance/payments', filters),
              ),
            )
          }
        >
          <Download aria-hidden="true" /> {t('common.exportCsv')}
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
            {t(key ? `payment.status.${key}` : 'common.all')}
          </button>
        ))}
      </div>
      <section className="px-card">
        <StateView
          resource={list}
          isEmpty={(d) => !d.data.length}
          empty={<span>{status || applied ? t('common.noMatches') : t('payments.empty')}</span>}
        >
          {(data) => (
            <>
              <RecordTable
                caption={ct('payments')}
                rows={data.data}
                columns={[
                  {
                    key: 'number',
                    label: ct('number'),
                    render: (r) => (
                      <>
                        <b>{r.number}</b>
                        {r.invoices.length > 0 && <small className="px-cell-sub">{r.invoices.join(', ')}</small>}
                      </>
                    ),
                  },
                  { key: 'customer', label: ct('customer'), render: (r) => r.customerName ?? '—' },
                  { key: 'date', label: t('payments.receivedOn'), render: (r) => day(r.receivedAt) },
                  {
                    key: 'method',
                    label: ct('method'),
                    render: (r) => (
                      <>
                        {methodLabel(r.method)}
                        {r.reference && <small className="px-cell-sub">{r.reference}</small>}
                      </>
                    ),
                  },
                  { key: 'amount', label: ct('amount'), className: 'px-num', render: (r) => <b>{money(r.amount, r.currency)}</b> },
                  { key: 'status', label: t('common.status'), render: (r) => <StatusBadge module="payments" status={r.status} /> },
                  {
                    key: 'actions',
                    label: t('common.actions'),
                    className: 'px-row-actions',
                    render: (r) =>
                      r.status === 'PENDING_VERIFICATION' && has(session, 'payments.verify') && !config.readOnly ? (
                        <button type="button" className="px-btn px-btn-primary" onClick={() => setConfirming(r)}>
                          {t('payments.confirm')}
                        </button>
                      ) : (
                        r.status === 'VERIFIED' &&
                        has(session, 'receipts.view') && (
                          <button type="button" className="px-btn px-btn-secondary" onClick={() => attempt(async () => onDocument(await openReceipt(r.id)))}>
                            {ct('receipt')}
                          </button>
                        )
                      ),
                  },
                ]}
              />
              <Pagination meta={data.meta} page={page} onPage={setPage} />
            </>
          )}
        </StateView>
      </section>
      {confirming && (
        <ConfirmDialog
          title={t('payments.confirmTitle', { amount: money(confirming.amount, confirming.currency) })}
          body={t('payments.confirmBody', { name: confirming.customerName ?? '—', method: methodLabel(confirming.method) })}
          confirmLabel={ct('verify')}
          onClose={() => setConfirming(null)}
          onConfirm={async () => {
            await post(`/finance/payments/${confirming.id}/verify`);
            toast(t('payments.confirmed', { amount: money(confirming.amount, confirming.currency) }));
            list.reload();
            onChanged();
          }}
        />
      )}
    </>
  );
}
