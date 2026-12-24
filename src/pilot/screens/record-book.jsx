import React, { useState } from 'react';
import { Archive, Pencil, Plus, Search, UserCheck } from 'lucide-react';
import { records } from '../api.js';
import { t } from '../i18n.js';
import { day, money, plainNumber } from '../format.js';
import { navigate } from '../router.js';
import { ConfirmDialog, Dialog, Field, FormError, PageHeader, Pagination, StateView, useResource, useToast } from '../ui.jsx';
import { BranchField, COUNTRIES, CURRENCIES, PersonSelect, RecordTable, branchName, defaultBranch, useDirectory } from './common.jsx';
import { has, post } from './launch-ui.jsx';

export const STAGES = ['new', 'contacted', 'qualified', 'lost'];
const SOURCES = ['referral', 'visit', 'phone', 'website', 'social', 'other'];
/** Website enquiries follow their own steps, with a reason for each change, in the Platform area. */
const isEnquiry = (row) => row.type === 'commercial-inquiry';
const contactOf = (d) => ({ name: d.contactName || d.contact, phone: d.phone || d.telephone, email: d.email });

const BOOKS = {
  leads: {
    type: 'lead',
    title: 'leads.title',
    subtitle: 'leads.subtitle',
    add: 'leads.new',
    edit: 'leads.edit',
    empty: 'leads.empty',
    emptyHint: 'leads.emptyHint',
    archive: 'leads.archive',
    permissions: { create: 'leads.create', update: 'leads.update', archive: 'leads.archive' },
  },
  suppliers: {
    type: 'supplier',
    title: 'suppliers.title',
    subtitle: 'suppliers.subtitle',
    add: 'suppliers.new',
    edit: 'suppliers.edit',
    empty: 'suppliers.empty',
    emptyHint: 'suppliers.emptyHint',
    archive: 'suppliers.archive',
    permissions: { create: 'suppliers.manage', update: 'suppliers.manage', archive: 'suppliers.manage' },
  },
};

/** One screen for both address books: people who may buy, and companies we buy from. */
export default function RecordBook({ book, session, query = {} }) {
  const toast = useToast();
  const config = BOOKS[book];
  const leads = book === 'leads';
  const readOnly = !!session.subscriptionNotice?.readOnly;
  const allowed = (action) => has(session, config.permissions[action]) && !readOnly;
  const [search, setSearch] = useState('');
  const [applied, setApplied] = useState('');
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState(null);
  const people = useDirectory(leads);
  const list = useResource(() => records.list(book, { page, limit: 25, search: applied || undefined }), [book, page, applied], { keep: true });
  const opened = useResource(() => (query.open ? records.get(book, query.open) : Promise.resolve(null)), [query.open]);
  const editing = dialog ?? (opened.data && { kind: 'edit', row: opened.data });
  const close = () => {
    setDialog(null);
    if (query.open) navigate(`/${book}`, { replace: true });
  };
  const convertible = (row) =>
    leads && !isEnquiry(row) && row.data.stage === 'qualified' && !row.data.convertedCustomerId && has(session, 'leads.convert') && has(session, 'customers.create') && !readOnly;
  const stageLabel = (row) => {
    if (row.data.convertedCustomerId) return t('leads.stage.converted');
    const key = `leads.stage.${String(row.data.stage ?? 'new').toLowerCase()}`;
    const text = t(key);
    return text === key ? row.data.stage : text;
  };
  const move = async (row, stage) => {
    try {
      await records.update('leads', row.id, { data: { stage } });
      toast(t('leads.moved', { name: row.name, stage: t(`leads.stage.${stage}`) }));
      list.reload();
    } catch (error) {
      toast(error.message, 'error');
    }
  };
  const columns = [
    {
      key: 'name',
      label: t('common.name'),
      render: (r) => (
        <>
          <b>{r.name}</b>
          {contactOf(r.data).name && <small className="px-cell-sub">{contactOf(r.data).name}</small>}
        </>
      ),
    },
    {
      key: 'contact',
      label: t('customers.contact'),
      render: (r) => {
        const { phone, email } = contactOf(r.data);
        return (
          <>
            {phone ? <a href={`tel:${phone.replace(/[^+0-9]/g, '')}`}>{phone}</a> : !email && '—'}
            {email && <small className="px-cell-sub">{email}</small>}
          </>
        );
      },
    },
    { key: 'city', label: t('customers.location'), render: (r) => [r.data.city, r.data.country].filter(Boolean).join(', ') || '—' },
    leads
      ? { key: 'value', label: t('leads.value'), className: 'px-num', render: (r) => (r.data.estimatedValue ? money(r.data.estimatedValue, r.data.currency ?? 'GNF') : '—') }
      : { key: 'category', label: t('stock.category'), render: (r) => r.data.category || '—' },
    leads && { key: 'owner', label: t('leads.owner'), render: (r) => people.find((p) => p.userId === r.data.assignedToUserId)?.name ?? '—' },
    session.branches?.length > 1 && { key: 'branch', label: t('common.branch'), render: (r) => branchName(session, r.branchId) },
    leads && { key: 'created', label: t('leads.received'), render: (r) => day(r.createdAt) },
    leads && {
      key: 'stage',
      label: t('leads.stage'),
      render: (r) =>
        allowed('update') && !isEnquiry(r) && !r.data.convertedCustomerId ? (
          <span className="px-inline-status">
            <select aria-label={t('leads.stageOf', { name: r.name })} value={r.data.stage ?? 'new'} onChange={(e) => move(r, e.target.value)}>
              {STAGES.map((stage) => (
                <option key={stage} value={stage}>
                  {t(`leads.stage.${stage}`)}
                </option>
              ))}
            </select>
          </span>
        ) : (
          <span className={`px-badge px-badge-${r.data.convertedCustomerId ? 'green' : 'gray'}`}>{stageLabel(r)}</span>
        ),
    },
    {
      key: 'actions',
      label: t('common.actions'),
      className: 'px-row-actions',
      render: (r) => (
        <>
          {convertible(r) && (
            <button type="button" className="px-btn px-btn-primary" onClick={() => setDialog({ kind: 'convert', row: r })}>
              <UserCheck aria-hidden="true" /> {t('leads.convert')}
            </button>
          )}
          {r.data.convertedCustomerId && has(session, 'customers.view') && (
            <a className="px-btn px-btn-secondary" href={`/customers/${r.data.convertedCustomerId}`}>
              {t('leads.openCustomer')}
            </a>
          )}
          {allowed('update') && !isEnquiry(r) && !r.data.convertedCustomerId && (
            <button type="button" className="px-icon-btn" title={t('common.edit')} aria-label={t('stock.editOf', { name: r.name })} onClick={() => setDialog({ kind: 'edit', row: r })}>
              <Pencil aria-hidden="true" />
            </button>
          )}
          {allowed('archive') && !isEnquiry(r) && (
            <button type="button" className="px-icon-btn px-danger" title={t(config.archive)} aria-label={`${t(config.archive)}: ${r.name}`} onClick={() => setDialog({ kind: 'archive', row: r })}>
              <Archive aria-hidden="true" />
            </button>
          )}
        </>
      ),
    },
  ].filter(Boolean);
  return (
    <>
      <PageHeader
        title={t(config.title)}
        description={t(config.subtitle)}
        actions={
          allowed('create') && (
            <button type="button" className="px-btn px-btn-primary" onClick={() => setDialog({ kind: 'edit' })}>
              <Plus aria-hidden="true" /> {t(config.add)}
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
      <section className="px-card">
        <StateView
          resource={list}
          isEmpty={(d) => !d.data.length}
          empty={
            applied ? (
              <span>{t('common.noMatches')}</span>
            ) : (
              <>
                <b>{t(config.empty)}</b>
                <span>{t(config.emptyHint)}</span>
              </>
            )
          }
        >
          {(data) => (
            <>
              <RecordTable caption={t(config.title)} rows={data.data} columns={columns} />
              <Pagination meta={data.meta} page={page} onPage={setPage} />
            </>
          )}
        </StateView>
      </section>
      {editing?.kind === 'edit' && (
        <EntryDialog key={editing.row?.id ?? 'new'} book={book} config={config} session={session} people={people} row={editing.row} locked={!!editing.row && (!allowed('update') || isEnquiry(editing.row) || !!editing.row.data.convertedCustomerId)} onClose={close} onSaved={list.reload} />
      )}
      {editing?.kind === 'archive' && (
        <ConfirmDialog
          title={t('book.archiveTitle', { name: editing.row.name })}
          body={t('book.archiveBody')}
          confirmLabel={t(config.archive)}
          danger
          onClose={close}
          onConfirm={async () => {
            await records.archive(book, editing.row.id);
            toast(t('book.archived', { name: editing.row.name }));
            list.reload();
          }}
        />
      )}
      {editing?.kind === 'convert' && (
        <ConfirmDialog
          title={t('leads.convertTitle', { name: editing.row.name })}
          body={t('leads.convertBody')}
          confirmLabel={t('leads.convert')}
          onClose={close}
          onConfirm={async () => {
            const customer = await post(`/records/leads/${editing.row.id}/convert`, {});
            toast(t('leads.converted', { name: customer.name }));
            navigate(`/customers/${customer.id}`);
          }}
        />
      )}
    </>
  );
}

function EntryDialog({ book, config, session, people, row, locked, onClose, onSaved }) {
  const toast = useToast();
  const leads = book === 'leads';
  const d = row?.data ?? {};
  const contact = contactOf(d);
  const [form, setForm] = useState({
    name: row?.name ?? '',
    branchId: row?.branchId ?? defaultBranch(session),
    contactName: contact.name ?? '',
    phone: contact.phone ?? '',
    email: contact.email ?? '',
    country: d.country ?? (row ? '' : 'GN'),
    city: d.city ?? '',
    address: d.address ?? '',
    notes: d.notes ?? d.message ?? '',
    ...(leads
      ? {
          stage: STAGES.includes(d.stage) ? d.stage : 'new',
          source: d.source ?? '',
          estimatedValue: d.estimatedValue ?? '',
          currency: d.currency ?? session.organization.defaultCurrency ?? 'GNF',
          assignedToUserId: row ? (d.assignedToUserId ?? null) : session.user.id,
        }
      : { category: d.category ?? '', taxId: d.taxId ?? '', paymentTerms: d.paymentTerms ?? '' }),
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e?.target ? e.target.value : e }));
  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    const { name, branchId, ...rest } = form;
    const data = Object.fromEntries(Object.entries(rest).map(([key, value]) => [key, typeof value === 'string' ? value.trim() : value]));
    if (leads) {
      data.estimatedValue = plainNumber(data.estimatedValue, data.currency);
      // Sent only when it changes: reassigning needs its own permission.
      if (row && data.assignedToUserId === (d.assignedToUserId ?? null)) delete data.assignedToUserId;
      if (data.estimatedValue && !/^\d{1,14}(\.\d{1,2})?$/.test(data.estimatedValue)) {
        setError(t('leads.valueInvalid'));
        setBusy(false);
        return;
      }
    }
    // Creating leaves blanks out; editing sends them, so a field can be cleared.
    if (!row) for (const key of Object.keys(data)) if (data[key] === '' || data[key] === null) delete data[key];
    try {
      if (row) await records.update(book, row.id, { name: name.trim(), data });
      else await records.create({ module: book, type: config.type, name: name.trim(), ...(branchId ? { branchId } : {}), data });
      toast(t('book.saved', { name: name.trim() }));
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };
  const text = (key, label, props = {}) => (
    <Field label={t(label)}>{(p) => <input {...p} maxLength={200} {...props} value={form[key]} onChange={set(key)} />}</Field>
  );
  return (
    <Dialog title={row ? t(locked ? 'book.details' : config.edit) : t(config.add)} onClose={onClose} wide>
      <form className="px-form" onSubmit={submit}>
        <fieldset className="px-plain" disabled={locked}>
          <div className="px-grid-2">
            <Field label={t(leads ? 'leads.name' : 'suppliers.name')} required>
              {(p) => <input {...p} data-autofocus required maxLength={200} value={form.name} onChange={set('name')} />}
            </Field>
            {text('contactName', 'customers.contactName', { maxLength: 120 })}
            {text('phone', 'common.phone', { type: 'tel', maxLength: 40, pattern: '[+0-9 \\(\\)\\.\\/\\-]{4,40}' })}
            {text('email', 'common.email', { type: 'email', maxLength: 254 })}
            <Field label={t('customers.country')}>
              {(p) => (
                <select {...p} value={form.country} onChange={set('country')}>
                  <option value="">{t('common.select')}</option>
                  {COUNTRIES.map((c) => (
                    <option key={c} value={c}>
                      {new Intl.DisplayNames([document.documentElement.lang || 'en'], { type: 'region' }).of(c)}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            {text('city', 'customers.city', { maxLength: 80 })}
            {!row && <BranchField session={session} value={form.branchId} onChange={set('branchId')} />}
            {leads ? (
              <>
                <Field label={t('leads.stage')}>
                  {(p) => (
                    <select {...p} value={form.stage} onChange={set('stage')}>
                      {STAGES.map((stage) => (
                        <option key={stage} value={stage}>
                          {t(`leads.stage.${stage}`)}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
                <Field label={t('leads.source')}>
                  {(p) => (
                    <select {...p} value={form.source} onChange={set('source')}>
                      <option value="">{t('common.select')}</option>
                      {SOURCES.map((source) => (
                        <option key={source} value={source}>
                          {t(`leads.source.${source}`)}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
                {text('estimatedValue', 'leads.value', { inputMode: 'decimal', maxLength: 24 })}
                <Field label={t('quotes.currency')}>
                  {(p) => (
                    <select {...p} value={form.currency} onChange={set('currency')}>
                      {CURRENCIES.map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </select>
                  )}
                </Field>
                {has(session, 'leads.assign') && <PersonSelect label={t('leads.owner')} people={people} value={form.assignedToUserId} onChange={set('assignedToUserId')} branchId={form.branchId} />}
              </>
            ) : (
              <>
                {text('category', 'stock.category', { maxLength: 100 })}
                {text('taxId', 'customers.taxId', { maxLength: 60 })}
                {text('paymentTerms', 'customers.paymentTerms', { maxLength: 120 })}
              </>
            )}
          </div>
          {text('address', 'customers.address', { maxLength: 300 })}
          <Field label={t('common.notes')}>{(p) => <textarea {...p} rows={3} maxLength={2000} value={form.notes} onChange={set('notes')} />}</Field>
        </fieldset>
        {error && <FormError>{error}</FormError>}
        <div className="px-actions">
          <button type="button" className="px-btn px-btn-secondary" onClick={onClose}>
            {t(locked ? 'common.close' : 'common.cancel')}
          </button>
          {!locked && (
            <button className="px-btn px-btn-primary" disabled={busy}>
              {t('common.save')}
            </button>
          )}
        </div>
      </form>
    </Dialog>
  );
}
