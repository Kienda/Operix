import React, { useEffect, useState } from 'react';
import { Ban, Check, Pencil, Plus, Printer, Trash2 } from 'lucide-react';
import { payslips } from '../api.js';
import { navigate } from '../router.js';
import { t } from '../i18n.js';
import { date, money } from '../format.js';
import {
  ConfirmDialog,
  Field,
  FormError,
  PageHeader,
  Pagination,
  StateView,
  useResource,
  useToast,
} from '../ui.jsx';
import { can } from '../PilotApp.jsx';
import { RecordTable } from './common.jsx';
import { PayslipDocument } from './payslip-document.jsx';

const CURRENCIES = ['GNF', 'USD', 'EUR'];
const TONE = { DRAFT: 'gray', APPROVED: 'green', CANCELLED: 'red' };
export const PayslipStatus = ({ status }) => (
  <span className={`px-badge px-badge-${TONE[status] ?? 'gray'}`}>{t(`payslips.status.${status}`)}</span>
);

/** Payroll staff: every paystub in their scope, drafts included. */
export function PayslipList({ session }) {
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const list = useResource(() => payslips.list({ page, status: status || undefined }), [page, status]);
  return (
    <>
      <PageHeader
        title={t('payslips.title')}
        description={t('payslips.subtitle')}
        actions={
          can(session, 'payroll.process') && (
            <a className="px-btn px-btn-primary" href="/payslips/new">
              <Plus aria-hidden="true" /> {t('payslips.new')}
            </a>
          )
        }
      />
      <div className="px-filters">
        <Field label={t('common.status')}>
          {(p) => (
            <select {...p} value={status} onChange={(e) => { setPage(1); setStatus(e.target.value); }}>
              <option value="">{t('common.all')}</option>
              {['DRAFT', 'APPROVED', 'CANCELLED'].map((s) => (
                <option key={s} value={s}>
                  {t(`payslips.status.${s}`)}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      <section className="px-card">
        <StateView resource={list} isEmpty={(d) => !d.data.length} empty={<span>{status ? t('common.noMatches') : t('payslips.empty')}</span>}>
          {(data) => (
            <>
              <RecordTable
                caption={t('payslips.title')}
                href={(row) => `/payslips/${row.id}`}
                rows={data.data}
                columns={[
                  { key: 'person', label: t('payslips.employee'), render: (s) => <><b>{s.employeeName}</b><small className="px-cell-sub">{s.number}</small></> },
                  { key: 'period', label: t('payslips.period'), render: (s) => t('payslips.periodValue', { start: date(s.periodStart), end: date(s.periodEnd) }) },
                  { key: 'net', label: t('payslips.net'), className: 'px-num', render: (s) => money(s.net, s.currency) },
                  { key: 'status', label: t('common.status'), render: (s) => <PayslipStatus status={s.status} /> },
                ]}
              />
              <Pagination meta={data.meta} page={page} onPage={setPage} />
            </>
          )}
        </StateView>
      </section>
    </>
  );
}

const blankLine = () => ({ label: '', amount: '' });

export function PayslipEditor({ session, id }) {
  const toast = useToast();
  const existing = useResource(() => (id ? payslips.get(id) : Promise.resolve(null)), [id]);
  const people = useResource(() => payslips.people(), []);
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (existing.loading || form) return;
    const s = existing.data;
    const strip = (items) => items.map(({ label, amount }) => ({ label, amount }));
    setForm(
      s
        ? { userId: s.userId, periodStart: s.periodStart, periodEnd: s.periodEnd, payDate: s.payDate, currency: s.currency, notes: s.notes ?? '', earnings: strip(s.earnings), deductions: strip(s.deductions) }
        : { userId: '', periodStart: '', periodEnd: '', payDate: '', currency: session.organization.defaultCurrency ?? 'GNF', notes: '', earnings: [blankLine()], deductions: [] },
    );
  }, [existing.loading]);
  if (existing.error || people.error) return <StateView resource={existing.error ? existing : people}>{() => null}</StateView>;
  if (!form || people.loading) return <StateView resource={{ loading: true }}>{() => null}</StateView>;
  if (existing.data && existing.data.status !== 'DRAFT') return <FormError>{t('payslips.onlyDraftEditable')}</FormError>;

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const setLine = (kind, index, key) => (e) =>
    setForm((f) => ({ ...f, [kind]: f[kind].map((l, i) => (i === index ? { ...l, [key]: e.target.value } : l)) }));
  const pattern = form.currency === 'GNF' ? '\\d{1,14}' : '\\d{1,14}(\\.\\d{1,2})?';
  const lines = (kind, legend) => (
    <fieldset className="px-lines">
      <legend>{legend}</legend>
      {form[kind].map((item, index) => (
        <div className="px-line px-pay-line" key={index}>
          <Field label={t('payslips.lineLabel')} required>
            {(p) => <input {...p} required maxLength={120} value={item.label} onChange={setLine(kind, index, 'label')} />}
          </Field>
          <Field label={t('payslips.lineAmount', { currency: form.currency })} required>
            {(p) => <input {...p} required inputMode="decimal" pattern={pattern} value={item.amount} onChange={setLine(kind, index, 'amount')} />}
          </Field>
          <button
            type="button"
            className="px-icon-btn"
            disabled={kind === 'earnings' && form[kind].length === 1}
            aria-label={t('payslips.removeLine', { n: index + 1 })}
            onClick={() => setForm((f) => ({ ...f, [kind]: f[kind].filter((_, i) => i !== index) }))}
          >
            <Trash2 aria-hidden="true" />
          </button>
        </div>
      ))}
      <button type="button" className="px-btn px-btn-secondary" disabled={form[kind].length >= 40} onClick={() => setForm((f) => ({ ...f, [kind]: [...f[kind], blankLine()] }))}>
        <Plus aria-hidden="true" /> {t(kind === 'earnings' ? 'payslips.addEarning' : 'payslips.addDeduction')}
      </button>
    </fieldset>
  );
  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    const clean = (items) => items.map((l) => ({ label: l.label.trim(), amount: l.amount.trim() }));
    const body = { ...form, notes: form.notes.trim(), earnings: clean(form.earnings), deductions: clean(form.deductions) };
    try {
      const saved = id ? await payslips.update(id, body) : await payslips.create(body);
      toast(t('payslips.saved'));
      navigate(`/payslips/${saved.id}`);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };
  return (
    <>
      <PageHeader
        eyebrow={<a href="/payslips">{t('payslips.title')}</a>}
        title={id ? t('payslips.editTitle', { number: existing.data.number }) : t('payslips.new')}
        description={t('payslips.editorHint')}
      />
      <form className="px-card px-form" onSubmit={submit}>
        <div className="px-grid-2">
          <Field label={t('payslips.employee')} required hint={people.data.length ? undefined : t('payslips.noPeople')}>
            {(p) => (
              <select {...p} required value={form.userId} onChange={set('userId')}>
                <option value="">{t('common.select')}</option>
                {people.data.map((person) => (
                  <option key={person.userId} value={person.userId}>
                    {person.name} ({person.email})
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={t('quotes.currency')} required>
            {(p) => (
              <select {...p} required value={form.currency} onChange={set('currency')}>
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={t('payslips.periodStart')} required>
            {(p) => <input {...p} type="date" required value={form.periodStart} onChange={set('periodStart')} />}
          </Field>
          <Field label={t('payslips.periodEnd')} required>
            {(p) => <input {...p} type="date" required min={form.periodStart || undefined} value={form.periodEnd} onChange={set('periodEnd')} />}
          </Field>
          <Field label={t('payslips.payDate')} required>
            {(p) => <input {...p} type="date" required value={form.payDate} onChange={set('payDate')} />}
          </Field>
        </div>
        {lines('earnings', t('payslips.earnings'))}
        {lines('deductions', t('payslips.deductions'))}
        <Field label={t('common.notes')} hint={t('payslips.notesHint')}>
          {(p) => <textarea {...p} rows={3} maxLength={1000} value={form.notes} onChange={set('notes')} />}
        </Field>
        <p className="px-muted">{t('payslips.totalsByServer')}</p>
        {error && <FormError>{error}</FormError>}
        <div className="px-actions">
          <a className="px-btn px-btn-secondary" href={id ? `/payslips/${id}` : '/payslips'}>
            {t('common.cancel')}
          </a>
          <button className="px-btn px-btn-primary" disabled={busy}>
            {t('payslips.saveDraft')}
          </button>
        </div>
      </form>
    </>
  );
}

export function PayslipDetail({ id, session }) {
  const toast = useToast();
  const slip = useResource(() => payslips.get(id), [id]);
  const [action, setAction] = useState(null);
  return (
    <StateView resource={slip}>
      {(s) => {
        const draft = s.status === 'DRAFT';
        const canIssue = draft && can(session, 'payroll.approve');
        const canWithdraw = s.status !== 'CANCELLED' && can(session, draft ? 'payroll.process' : 'payroll.approve');
        const withdrawLabel = t(draft ? 'payslips.action.discard' : 'payslips.action.withdraw');
        return (
          <>
            <PageHeader
              eyebrow={<a href="/payslips">{t('payslips.title')}</a>}
              title={t('payslips.detailTitle', { number: s.number })}
              description={<PayslipStatus status={s.status} />}
              actions={
                <>
                  <button type="button" className="px-btn px-btn-secondary" onClick={() => window.print()}>
                    <Printer aria-hidden="true" /> {t('payslips.print')}
                  </button>
                  {draft && can(session, 'payroll.process') && (
                    <a className="px-btn px-btn-secondary" href={`/payslips/${s.id}/edit`}>
                      <Pencil aria-hidden="true" /> {t('common.edit')}
                    </a>
                  )}
                  {canIssue && (
                    <button type="button" className="px-btn px-btn-primary" onClick={() => setAction('issue')}>
                      <Check aria-hidden="true" /> {t('payslips.action.issue')}
                    </button>
                  )}
                  {canWithdraw && (
                    <button type="button" className="px-btn px-btn-ghost-danger" onClick={() => setAction('withdraw')}>
                      <Ban aria-hidden="true" /> {withdrawLabel}
                    </button>
                  )}
                </>
              }
            />
            <p className="px-muted">{t(`payslips.visibility.${s.status}`)}</p>
            {s.withdrawnReason && (
              <p className="px-notes">
                {t('payslips.withdrawnReason')} : {s.withdrawnReason}
              </p>
            )}
            <PayslipDocument slip={s} organization={session.organization.name} />
            {action && (
              <ConfirmDialog
                title={t(`payslips.confirm.${action}.title`, { number: s.number, name: s.employeeName })}
                body={t(`payslips.confirm.${action}.body`)}
                confirmLabel={action === 'issue' ? t('payslips.action.issue') : withdrawLabel}
                danger={action === 'withdraw'}
                reason={action === 'withdraw' ? { label: t('payslips.reason'), required: true } : undefined}
                onClose={() => setAction(null)}
                onConfirm={async (reason) => {
                  await (action === 'issue' ? payslips.issue(s.id) : payslips.withdraw(s.id, reason));
                  toast(t(`payslips.done.${action}`));
                  slip.reload();
                }}
              />
            )}
          </>
        );
      }}
    </StateView>
  );
}
