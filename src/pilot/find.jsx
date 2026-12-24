import React, { useEffect, useState } from 'react';
import { ClipboardList, FileText, Package, Search, Target, Truck, Users, Wallet, BriefcaseBusiness, ListTodo } from 'lucide-react';
import { workspace } from './api.js';
import { t } from './i18n.js';
import { Dialog, Field } from './ui.jsx';

const q = encodeURIComponent;
/** Where each kind of result opens. A kind without a screen is not listed. */
const RESULTS = {
  customers: { label: 'nav.customers', icon: Users, href: (r) => `/customers/${r.id}` },
  leads: { label: 'nav.leads', icon: Target, href: (r) => `/leads?open=${r.id}` },
  quotations: { label: 'nav.quotations', icon: FileText, href: (r) => `/quotations/${r.id}` },
  invoices: { label: 'find.invoice', icon: FileText, href: (r) => `/commercial?open=${r.id}` },
  payments: { label: 'find.payment', icon: Wallet, href: (r) => `/commercial?tab=payments&search=${q(r.number)}` },
  inventory: { label: 'nav.inventory', icon: Package, href: (r) => `/inventory?search=${q(r.number)}` },
  projects: { label: 'nav.projects', icon: BriefcaseBusiness, href: (r) => `/projects/${r.id}` },
  tasks: { label: 'nav.tasks', icon: ListTodo, href: (r) => `/tasks?focus=${r.id}` },
  suppliers: { label: 'nav.suppliers', icon: Truck, href: (r) => `/suppliers?open=${r.id}` },
  'purchase-orders': { label: 'nav.purchaseOrders', icon: ClipboardList, href: (r) => `/purchase-orders?open=${r.id}` },
};

/** One search box for records and menu entries; Ctrl+K (or Cmd+K) opens it anywhere. */
export function Find({ pages }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (event) => {
      if (event.key.toLowerCase() !== 'k' || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return;
      if (document.body.classList.contains('px-modal-open')) return;
      event.preventDefault();
      setOpen(true);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  return (
    <>
      <button type="button" className="px-find" onClick={() => setOpen(true)} aria-label={t('find.open')}>
        <Search aria-hidden="true" />
        <span>{t('find.placeholder')}</span>
        <kbd aria-hidden="true">Ctrl K</kbd>
      </button>
      {open && <FindDialog pages={pages} onClose={() => setOpen(false)} />}
    </>
  );
}

const plain = (text) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

function FindDialog({ pages, onClose }) {
  const [text, setText] = useState('');
  const [state, setState] = useState({ query: '', rows: [], failed: false });
  const query = text.trim();
  useEffect(() => {
    if (query.length < 2) return undefined;
    let live = true;
    const timer = setTimeout(() => {
      workspace
        .search(query)
        .then(({ data }) => live && setState({ query, rows: data.filter((row) => RESULTS[row.module]), failed: false }))
        .catch(() => live && setState({ query, rows: [], failed: true }));
    }, 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [query]);
  const matches = query ? pages.filter((page) => plain(page.label).includes(plain(query))) : pages;
  const ready = query.length >= 2 && state.query === query;
  return (
    <Dialog title={t('find.title')} onClose={onClose}>
      <Field label={t('find.label')} hint={t('find.hint')}>
        {(p) => (
          <input {...p} data-autofocus type="search" autoComplete="off" maxLength={100} value={text} onChange={(e) => setText(e.target.value)} />
        )}
      </Field>
      <ul className="px-find-results" onClick={(e) => e.target.closest('a') && onClose()}>
        {ready &&
          state.rows.map((row) => {
            const { icon: Icon, label, href } = RESULTS[row.module];
            return (
              <li key={`${row.module}-${row.id}`}>
                <a href={href(row)}>
                  <Icon aria-hidden="true" />
                  <span>
                    <b>{row.name}</b>
                    <small>{[t(label), row.number].filter(Boolean).join(' · ')}</small>
                  </span>
                </a>
              </li>
            );
          })}
        {matches.map(({ path, label, icon: Icon }) => (
          <li key={path}>
            <a href={path}>
              <Icon aria-hidden="true" />
              <span>{label}</span>
            </a>
          </li>
        ))}
      </ul>
      <p className="px-muted" role="status">
        {ready && state.failed ? t('common.loadFailed') : ready && !state.rows.length ? t('find.none') : ''}
      </p>
    </Dialog>
  );
}
