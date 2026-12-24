import React, { useState } from 'react';
import { Building2, Pencil } from 'lucide-react';
import { api, auth, organization, session as store } from '../api.js';
import { date } from '../format.js';
import { getLanguage, t } from '../i18n.js';
import { COUNTRIES, CURRENCIES } from './common.jsx';
import { Dialog, Field, FormError, StateView, useResource, useToast } from '../ui.jsx';

const suggestCode = (name) =>
  name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .slice(0, 12)
    .replace(/^-+|-+$/g, '');
const countryName = (code) => new Intl.DisplayNames([getLanguage()], { type: 'region' }).of(code) ?? code;

function AddDialog({ company, onClose, onDone }) {
  const toast = useToast();
  const [form, setForm] = useState({
    name: '',
    code: null,
    country: 'GN',
    currency: company.defaultCurrency,
    timezone: company.timezone,
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const change = (key) => (e) => {
    const { value } = e.target;
    setForm((f) => ({ ...f, [key]: value }));
  };
  const code = form.code ?? suggestCode(form.name);
  const zones = [...new Set([company.timezone, ...Intl.supportedValuesOf('timeZone')])];
  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/organization/branches', {
        method: 'POST',
        body: { ...form, name: form.name.trim(), code: code.toUpperCase() },
      });
      toast(t('establishments.added', { name: form.name.trim() }));
      onDone();
      onClose();
    } catch (err) {
      setError(
        err.status === 409
          ? t('establishments.codeTaken')
          : /limit reached/.test(err.message)
            ? t('establishments.limitReached')
            : err.message,
      );
      setBusy(false);
    }
  };
  return (
    <Dialog title={t('establishments.add')} description={t('establishments.addBody')} onClose={onClose}>
      <form className="px-form" onSubmit={submit}>
        <Field label={t('establishments.name')} required>
          {(p) => <input {...p} data-autofocus required minLength={2} maxLength={120} value={form.name} onChange={change('name')} />}
        </Field>
        <Field label={t('establishments.code')} hint={t('establishments.codeHint')} required>
          {(p) => <input {...p} required pattern="[A-Za-z0-9\-]{2,12}" maxLength={12} value={code} onChange={change('code')} />}
        </Field>
        <Field label={t('customers.country')} required>
          {(p) => (
            <select {...p} required value={form.country} onChange={change('country')}>
              {COUNTRIES.map((c) => (
                <option key={c} value={c}>{countryName(c)}</option>
              ))}
            </select>
          )}
        </Field>
        <Field label={t('establishments.currency')} required>
          {(p) => (
            <select {...p} required value={form.currency} onChange={change('currency')}>
              {CURRENCIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          )}
        </Field>
        <Field label={t('establishments.timezone')} required>
          {(p) => (
            <select {...p} required value={form.timezone} onChange={change('timezone')}>
              {zones.map((z) => (
                <option key={z}>{z}</option>
              ))}
            </select>
          )}
        </Field>
        {error && <FormError>{error}</FormError>}
        <div className="px-actions">
          <button type="button" className="px-btn px-btn-secondary" onClick={onClose}>{t('common.cancel')}</button>
          <button className="px-btn px-btn-primary" disabled={busy}>{t('establishments.add')}</button>
        </div>
      </form>
    </Dialog>
  );
}

function CompanyDialog({ company, onClose, onDone }) {
  const toast = useToast();
  const [form, setForm] = useState({ name: company.name, defaultCurrency: company.defaultCurrency, timezone: company.timezone });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const change = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const zones = [...new Set([company.timezone, ...Intl.supportedValuesOf('timeZone')])];
  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/organization', { method: 'PATCH', body: { ...form, name: form.name.trim() } });
      toast(t('company.saved'));
      onDone();
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };
  return (
    <Dialog title={t('company.edit')} description={t('company.editHint')} onClose={onClose}>
      <form className="px-form" onSubmit={submit}>
        <Field label={t('company.name')} required>
          {(p) => <input {...p} data-autofocus required minLength={2} maxLength={120} value={form.name} onChange={change('name')} />}
        </Field>
        <Field label={t('company.currency')} hint={t('company.currencyHint')} required>
          {(p) => (
            <select {...p} required value={form.defaultCurrency} onChange={change('defaultCurrency')}>
              {CURRENCIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          )}
        </Field>
        <Field label={t('establishments.timezone')} required>
          {(p) => (
            <select {...p} required value={form.timezone} onChange={change('timezone')}>
              {zones.map((z) => (
                <option key={z}>{z}</option>
              ))}
            </select>
          )}
        </Field>
        {error && <FormError>{error}</FormError>}
        <div className="px-actions">
          <button type="button" className="px-btn px-btn-secondary" onClick={onClose}>{t('common.cancel')}</button>
          <button className="px-btn px-btn-primary" disabled={busy}>{t('common.save')}</button>
        </div>
      </form>
    </Dialog>
  );
}

/** Who did what: known actions in words, technical requests left out. */
export function ActivityLog() {
  const log = useResource(async () => {
    const [rows, people] = await Promise.all([organization.audit(), organization.directory().catch(() => [])]);
    const names = Object.fromEntries(people.map((p) => [p.userId, p.name]));
    return rows
      .map((row) => ({ ...row, text: t(`activity.${row.action}`), person: names[row.userId] }))
      .filter((row) => row.text !== `activity.${row.action}`);
  }, []);
  return (
    <section className="px-card">
      <h2>{t('log.title')}</h2>
      <p className="px-muted">{t('log.hint')}</p>
      <StateView resource={log} isEmpty={(rows) => !rows.length} empty={<span>{t('log.empty')}</span>}>
        {(rows) => (
          <ul className="px-list px-scroll">
            {rows.map((row) => (
              <li key={row.id}>
                <div>
                  <b>{row.text}</b>
                  <span>{[row.person, date(row.createdAt)].filter(Boolean).join(' · ')}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </StateView>
    </section>
  );
}

export default function Establishments() {
  const company = useResource(() => organization.get(), []);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(false);
  const refresh = async () => {
    company.reload();
    // Every other screen reads establishments from the session.
    const profile = await auth.me().catch(() => null);
    if (profile) store.set({ ...store.get(), ...profile });
  };
  return (
    <section className="px-card">
      <h2>{t('establishments.title')}</h2>
      <StateView resource={company}>
        {(data) => {
          const limit = data.limits?.branches ?? null;
          const active = data.branches.filter((b) => b.isActive).length;
          const full = limit !== null && active >= limit;
          return (
            <>
              <div className="px-card-head">
                <p>
                  <b>{data.name}</b> · {data.defaultCurrency} · {data.timezone}
                </p>
                <button type="button" className="px-btn px-btn-secondary" onClick={() => setEditing(true)}>
                  <Pencil aria-hidden="true" /> {t('company.edit')}
                </button>
              </div>
              {editing && <CompanyDialog company={data} onClose={() => setEditing(false)} onDone={refresh} />}
              <p>
                {limit === null
                  ? t('establishments.usageUnlimited', { count: active })
                  : t('establishments.usage', { count: active, limit })}
              </p>
              {data.branches.length ? (
                <ul className="px-list">
                  {data.branches.map((b) => (
                    <li key={b.id}>
                      <div>
                        <b>{b.name}</b>
                        <span>{b.code} · {countryName(b.country)} · {b.currency}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>{t('establishments.empty')}</p>
              )}
              {full && <p role="status">{t('establishments.limitReached')}</p>}
              <button type="button" className="px-btn px-btn-secondary" disabled={full} onClick={() => setAdding(true)}>
                <Building2 aria-hidden="true" /> {t('establishments.add')}
              </button>
              {adding && <AddDialog company={data} onClose={() => setAdding(false)} onDone={refresh} />}
            </>
          );
        }}
      </StateView>
    </section>
  );
}
