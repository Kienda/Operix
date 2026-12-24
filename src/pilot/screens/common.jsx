import React, { useEffect, useState } from 'react';
import { organization, records } from '../api.js';
import { t } from '../i18n.js';
import { Field, useResource } from '../ui.jsx';

export const CURRENCIES = ['GNF', 'USD', 'EUR'];
export const COUNTRIES = ['GN', 'US', 'SN', 'ML', 'CI', 'SL', 'LR', 'FR', 'CA', 'GB'];

/** Active colleagues the caller may assign; empty (not an error) when the caller cannot assign. */
export function useDirectory(enabled = true) {
  const [people, setPeople] = useState([]);
  useEffect(() => {
    if (!enabled) return undefined;
    let live = true;
    organization
      .directory()
      .then((list) => live && setPeople(list))
      .catch(() => live && setPeople([]));
    return () => {
      live = false;
    };
  }, [enabled]);
  return people;
}

export function BranchField({ session, value, onChange, disabled }) {
  const branches = session.branches ?? [];
  if (branches.length <= 1) return null;
  return (
    <Field label={t('common.branch')} required>
      {(p) => (
        <select {...p} required value={value ?? ''} onChange={(e) => onChange(e.target.value)} disabled={disabled}>
          <option value="">{t('common.select')}</option>
          {branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

export function PersonSelect({ label, people, value, onChange, branchId, hint }) {
  const eligible = people.filter((p) => !branchId || !p.branchIds.length || p.branchIds.includes(branchId));
  return (
    <Field label={label} hint={hint}>
      {(p) => (
        <select {...p} value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
          <option value="">{t('common.unassigned')}</option>
          {eligible.map((person) => (
            <option key={person.userId} value={person.userId}>
              {person.name}
              {person.role ? ` — ${person.role}` : ''}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

/**
 * Chooses one active customer. Past 100 customers the list is only the first page, so a
 * search box appears. `onChange(id, customer)` also runs once for a preselected customer.
 */
export function CustomerSelect({ label, value, onChange, required, hint, emptyLabel, optionLabel = (c) => c.name }) {
  const [search, setSearch] = useState('');
  const [applied, setApplied] = useState('');
  const [chosen, setChosen] = useState(null);
  const list = useResource(
    () => records.list('customers', { limit: 100, status: 'ACTIVE,PENDING', search: applied || undefined }),
    [applied],
    { keep: true },
  );
  useEffect(() => {
    const timer = setTimeout(() => setApplied(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);
  const [many, setMany] = useState(false);
  const rows = list.data?.data ?? [];
  useEffect(() => {
    if (list.data?.meta.total > 100) setMany(true);
  }, [list.data]);
  useEffect(() => {
    if (!value || chosen?.id === value || !list.data) return undefined;
    let live = true;
    const found = rows.find((c) => c.id === value);
    (found ? Promise.resolve(found) : records.get('customers', value))
      .then((customer) => {
        if (!live) return;
        setChosen(customer);
        onChange(customer.id, customer);
      })
      .catch(() => live && onChange('', null));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, list.data]);
  const options = chosen && chosen.id === value && !rows.some((c) => c.id === value) ? [chosen, ...rows] : rows;
  return (
    <div className="px-stack-tight">
      {many && (
        <Field label={t('customers.find')}>
          {(p) => <input {...p} type="search" maxLength={100} value={search} onChange={(e) => setSearch(e.target.value)} />}
        </Field>
      )}
      <Field label={label} required={required} hint={hint} error={list.error?.message}>
        {(p) => (
          <select
            {...p}
            required={!emptyLabel}
            value={value ?? ''}
            onChange={(e) => {
              const customer = options.find((c) => c.id === e.target.value) ?? null;
              setChosen(customer);
              onChange(e.target.value, customer);
            }}
          >
            <option value="">{list.loading ? t('common.loading') : (emptyLabel ?? t('common.select'))}</option>
            {options.map((c) => (
              <option key={c.id} value={c.id}>
                {optionLabel(c)}
              </option>
            ))}
          </select>
        )}
      </Field>
    </div>
  );
}

export const branchName = (session, id) => session.branches?.find((b) => b.id === id)?.name ?? '—';
export const defaultBranch = (session) => (session.branches?.length === 1 ? session.branches[0].id : '');

/** Semantic table; each row's first cell is a real link so keyboard users can open it. */
export function RecordTable({ caption, columns, rows, href }) {
  return (
    <div className="px-table-wrap">
      <table className="px-table">
        <caption className="px-sr">{caption}</caption>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col" className={c.className}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              {columns.map((c, index) => (
                <td key={c.key} className={c.className} data-label={c.label}>
                  {index === 0 && href ? <a href={href(row)}>{c.render(row)}</a> : c.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
