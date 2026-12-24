import React, { useState } from 'react';
import {
  AlertTriangle, ArrowRight, Banknote, BriefcaseBusiness, CalendarClock, CheckCircle2, Circle, FileText,
  HandCoins, ListTodo, Package, Plus, Users, X,
} from 'lucide-react';
import { api, organization, records, workspace } from '../api.js';
import { t } from '../i18n.js';
import { compact, date, money, monthName } from '../format.js';
import { PageHeader, StateView, StatusBadge, useResource } from '../ui.jsx';
import { can } from '../PilotApp.jsx';

const every = (s, ...permissions) => permissions.every((p) => can(s, p));
export const seesFinance = (s) => every(s, 'invoices.view', 'payments.view', 'balances.view');

const TILES = {
  customers: { icon: Users, href: () => '/customers' },
  quotations: { icon: FileText, href: () => '/quotations?status=PENDING' },
  projects: { icon: BriefcaseBusiness, href: () => '/projects?status=IN_PROGRESS' },
  tasks: { icon: ListTodo, href: (s) => (s.dataScope === 'self' ? '/tasks' : '/tasks?view=all') },
  attendance: { icon: CalendarClock, href: () => '/my-attendance' },
  receivables: { icon: HandCoins, href: () => '/commercial?status=OPEN' },
  payments: { icon: Banknote, href: () => '/commercial?tab=payments' },
  inventory: { icon: Package, href: () => '/inventory' },
};
/** Money figures come once per currency, as "receivables-GNF" with the value "1500000 GNF". */
const baseKey = (metric) => metric.key.replace(/-[A-Z]{3}$/, '');
function metricLabel(metric, own) {
  const base = baseKey(metric);
  const key = `dashboard.metric.${base}${base === 'tasks' && own ? '.own' : ''}`;
  const text = t(key);
  return text === key ? metric.label : text;
}
function metricValue({ value }) {
  const amount = /^(-?\d+(?:\.\d+)?) ([A-Z]{3})$/.exec(value);
  return amount ? money(amount[1], amount[2]) : value;
}

export default function Dashboard({ session }) {
  const finance = seesFinance(session);
  const summary = useResource(() => workspace.dashboard(), [session.organization.id]);
  const myTasks = useResource(
    () =>
      can(session, 'tasks.view')
        ? records.list('tasks', { assignee: 'me', status: 'DRAFT,PENDING,IN_PROGRESS', limit: 8 })
        : Promise.resolve(null),
    [session.user.id],
  );
  const quick = session.subscriptionNotice?.readOnly
    ? []
    : [
        every(session, 'invoices.create', 'invoices.issue', 'invoices.view') && ['/commercial?new=1', 'quick.invoice'],
        can(session, 'customers.create') && ['/customers?new=1', 'dashboard.newCustomer'],
        can(session, 'quotations.create') && ['/quotations/new', 'dashboard.newQuotation'],
        can(session, 'projects.create') && ['/projects/new', 'dashboard.newProject'],
      ].filter(Boolean);
  return (
    <>
      <PageHeader
        eyebrow={session.organization.name}
        title={t('dashboard.welcome', { name: session.user.firstName })}
        description={t('dashboard.subtitle')}
        actions={quick.map(([href, label]) => (
          <a key={href} className="px-btn px-btn-secondary" href={href}>
            <Plus aria-hidden="true" /> {t(label)}
          </a>
        ))}
      />
      {can(session, 'settings.manage') && <GettingStarted session={session} />}
      <StateView resource={summary}>
        {(data) => (
          <section aria-label={t('dashboard.metrics')} className="px-metrics">
            {data.metrics.map((metric) => {
              const { icon: Icon, href } = TILES[baseKey(metric)] ?? { icon: ListTodo, href: () => '/dashboard' };
              return (
                <a key={metric.key} className="px-metric" href={href(session)}>
                  <span className="px-metric-icon" aria-hidden="true">
                    <Icon />
                  </span>
                  <span>{metricLabel(metric, session.dataScope === 'self')}</span>
                  <strong>{metricValue(metric)}</strong>
                </a>
              );
            })}
            {data.metrics.length === 0 && <p className="px-muted">{t('dashboard.noMetrics')}</p>}
          </section>
        )}
      </StateView>
      {finance && <FinancePanels session={session} />}
      <div className={can(session, 'tasks.view') ? 'px-panels' : undefined}>
        {can(session, 'tasks.view') && (
          <section className="px-card">
            <div className="px-card-head">
              <h2>{t('dashboard.myTasks')}</h2>
              <a className="px-link" href="/tasks">
                {t('common.viewAll')} <ArrowRight aria-hidden="true" />
              </a>
            </div>
            <StateView resource={myTasks} isEmpty={(d) => !d?.data.length} empty={<span>{t('dashboard.noTasks')}</span>}>
              {(data) => (
                <ul className="px-list">
                  {data.data.map((task) => (
                    <li key={task.id}>
                      <a href={`/tasks?focus=${task.id}`}>
                        <b>{task.name}</b>
                        <span>
                          {data.related.records[task.data.projectId]?.name ?? t('tasks.restrictedProject')}
                          {task.data.dueDate ? ` · ${t('tasks.due', { date: date(task.data.dueDate) })}` : ''}
                        </span>
                      </a>
                      <StatusBadge module="tasks" status={task.status} />
                    </li>
                  ))}
                </ul>
              )}
            </StateView>
          </section>
        )}
        <Activity rows={summary.data?.activity ?? []} />
      </div>
      <p className="px-footnote">{t('dashboard.pilotNote')}</p>
    </>
  );
}

/** Sales against receipts, what customers owe, and what needs a decision today. */
function FinancePanels({ session }) {
  const overview = useResource(() => api('/finance/overview'), [session.organization.id, session.role?.id]);
  const stock = useResource(
    () => (can(session, 'inventory.view') ? api('/inventory/items?lowStock=true') : Promise.resolve([])),
    [session.organization.id, session.role?.id],
  );
  const [chosen, setChosen] = useState('');
  return (
    <StateView resource={overview}>
      {({ currencies, pendingPayments }) => {
        const home = session.organization.defaultCurrency;
        const current =
          currencies.find((c) => c.currency === chosen) ?? currencies.find((c) => c.currency === home) ?? currencies[0];
        const lowStock = (stock.data ?? []).filter((item) => Number(item.minimumStock) > 0).length;
        if (!current && !pendingPayments && !lowStock) return null;
        const alerts = [
          current?.overdueInvoices > 0 && {
            href: '/commercial?status=OVERDUE',
            icon: AlertTriangle,
            text: t('dashboard.alert.overdue', { count: current.overdueInvoices, amount: money(current.overdue, current.currency) }),
          },
          pendingPayments > 0 && {
            href: '/commercial?tab=payments&status=PENDING_VERIFICATION',
            icon: Banknote,
            text: t('dashboard.alert.pending', { count: pendingPayments }),
          },
          lowStock > 0 && { href: '/inventory?low=1', icon: Package, text: t('dashboard.alert.stock', { count: lowStock }) },
        ].filter(Boolean);
        return (
          <div className="px-panels">
            <section className="px-card">
              <div className="px-card-head">
                <h2>{t('dashboard.salesChart')}</h2>
                {currencies.length > 1 && (
                  <CurrencyChips currencies={currencies.map((c) => c.currency)} value={current.currency} onChange={setChosen} />
                )}
              </div>
              {current ? <SalesChart data={current} /> : <p className="px-muted">{t('dashboard.noSales')}</p>}
            </section>
            <div className="px-stack">
              {alerts.length > 0 && (
                <section className="px-card">
                  <h2>{t('dashboard.attention')}</h2>
                  <ul className="px-todo">
                    {alerts.map(({ href, icon: Icon, text }) => (
                      <li key={href}>
                        <a href={href}>
                          <Icon aria-hidden="true" />
                          <span>{text}</span>
                          <ArrowRight aria-hidden="true" />
                        </a>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {current && (
                <section className="px-card">
                  <div className="px-card-head">
                    <h2>{t('dashboard.receivables')}</h2>
                    <a className="px-link" href="/commercial?status=OPEN">
                      {t('common.viewAll')} <ArrowRight aria-hidden="true" />
                    </a>
                  </div>
                  <Receivables data={current} />
                </section>
              )}
            </div>
          </div>
        );
      }}
    </StateView>
  );
}

export function CurrencyChips({ currencies, value, onChange }) {
  return (
    <div className="px-chips" role="group" aria-label={t('quotes.currency')}>
      {currencies.map((currency) => (
        <button key={currency} type="button" aria-pressed={currency === value} onClick={() => onChange(currency)}>
          {currency}
        </button>
      ))}
    </div>
  );
}

/** How long customers have owed the money, from not due yet to more than 60 days. */
export function Receivables({ data }) {
  const total = Number(data.outstanding);
  if (!total) return <p className="px-muted">{t('dashboard.nothingOwed')}</p>;
  return (
    <ul className="px-ages">
      {data.receivables.map((row) => (
        <li key={row.key} className={row.key === 'current' ? undefined : 'px-late'}>
          <div>
            <span>{t(`receivables.${row.key}`)}</span>
            <b>{money(row.amount, data.currency)}</b>
          </div>
          <progress className="px-meter" max={total} value={Math.max(0, Number(row.amount))} aria-label={t(`receivables.${row.key}`)} />
        </li>
      ))}
    </ul>
  );
}

/** Two bars a month. The table below it gives the same figures to screen readers. */
export function SalesChart({ data }) {
  const width = 640;
  const height = 240;
  const left = 58;
  const bottom = 26;
  const top = 10;
  const peak = Math.max(1, ...data.months.flatMap((m) => [Number(m.invoiced), Number(m.collected)]));
  const step = 10 ** Math.floor(Math.log10(peak));
  const max = [1, 2, 2.5, 5, 10].map((n) => n * step).find((n) => n >= peak) ?? peak;
  const y = (value) => top + (height - top - bottom) * (1 - value / max);
  const slot = (width - left) / data.months.length;
  const bar = Math.min(30, slot / 3);
  return (
    <>
      <ul className="px-chart-legend" aria-hidden="true">
        <li>{t('dashboard.invoiced')}</li>
        <li>{t('dashboard.collected')}</li>
      </ul>
      <svg className="px-chart" viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
        {[0, 0.5, 1].map((part) => (
          <g key={part}>
            <line x1={left} x2={width} y1={y(max * part)} y2={y(max * part)} />
            <text x={left - 8} y={y(max * part) + 4} textAnchor="end">
              {compact(max * part)}
            </text>
          </g>
        ))}
        {data.months.map((m, i) => {
          const x = left + slot * i + slot / 2;
          return (
            <g key={m.month}>
              {[
                ['px-bar-a', m.invoiced, x - bar - 1, 'dashboard.invoiced'],
                ['px-bar-b', m.collected, x + 1, 'dashboard.collected'],
              ].map(([className, value, at, label]) => (
                <rect key={label} className={className} x={at} width={bar} y={y(Number(value))} height={Math.max(0, y(0) - y(Number(value)))} rx="3">
                  <title>{`${monthName(m.month, 'long')} · ${t(label)}: ${money(value, data.currency)}`}</title>
                </rect>
              ))}
              <text x={x} y={height - 6} textAnchor="middle">
                {monthName(m.month)}
              </text>
            </g>
          );
        })}
      </svg>
      <table className="px-sr">
        <caption>{t('dashboard.salesChart')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('attendance.month')}</th>
            <th scope="col">{t('dashboard.invoiced')}</th>
            <th scope="col">{t('dashboard.collected')}</th>
          </tr>
        </thead>
        <tbody>
          {data.months.map((m) => (
            <tr key={m.month}>
              <th scope="row">{monthName(m.month, 'long')}</th>
              <td>{money(m.invoiced, data.currency)}</td>
              <td>{money(m.collected, data.currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

/** Known business events only: raw technical log lines help nobody here. */
function Activity({ rows }) {
  const known = rows
    .map((row) => ({ ...row, text: t(`activity.${row.action}`) }))
    .filter((row) => row.text !== `activity.${row.action}`);
  if (!known.length) return null;
  return (
    <section className="px-card">
      <h2>{t('dashboard.activity')}</h2>
      <ul className="px-list">
        {known.map((row) => (
          <li key={row.id}>
            <div>
              <b>{row.text}</b>
              <span>{date(row.createdAt)}</span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** First steps for a new company, worked out from what already exists; it disappears when done. */
function GettingStarted({ session }) {
  const key = `operix.start.hidden:${session.organization.id}`;
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(key) === '1';
    } catch {
      return false;
    }
  });
  const steps = useResource(async () => {
    if (hidden) return [];
    const [config, customers, items, invoices, members] = await Promise.all([
      can(session, 'invoices.view') ? api('/commercial/configuration') : null,
      can(session, 'customers.create') ? records.list('customers', { limit: 1 }) : null,
      can(session, 'inventory.receive') && can(session, 'inventory.view') ? api('/inventory/items') : null,
      can(session, 'invoices.issue') && can(session, 'invoices.view') ? api('/finance/invoices?page=1&limit=1') : null,
      can(session, 'users.manage') ? organization.users() : null,
    ]);
    return [
      config && {
        href: config.brandManaged ? '/documents/identity' : '/commercial?tab=settings',
        label: 'start.identity',
        done: config.brandManaged || !!config.brand?.address,
      },
      customers && { href: '/customers?new=1', label: 'start.customer', done: customers.meta.total > 0 },
      items && { href: '/inventory?new=1', label: 'start.product', done: items.length > 0 },
      invoices && { href: '/commercial?new=1', label: 'start.invoice', done: invoices.meta.total > 0 },
      members && { href: '/team', label: 'start.team', done: members.length > 1 },
    ].filter(Boolean);
  }, [hidden, session.organization.id, session.role?.id]);
  if (hidden || !steps.data || steps.data.every((step) => step.done)) return null;
  const done = steps.data.filter((step) => step.done).length;
  return (
    <section className="px-card">
      <div className="px-card-head">
        <h2>{t('start.title')}</h2>
        <button
          type="button"
          className="px-icon-btn"
          aria-label={t('start.hide')}
          title={t('start.hide')}
          onClick={() => {
            try {
              localStorage.setItem(key, '1');
            } catch {
              /* hidden for this visit only */
            }
            setHidden(true);
          }}
        >
          <X aria-hidden="true" />
        </button>
      </div>
      <p className="px-muted">{t('start.progress', { done, total: steps.data.length })}</p>
      <ul className="px-todo">
        {steps.data.map((step) => (
          <li key={step.label}>
            <a href={step.href}>
              {step.done ? <CheckCircle2 aria-hidden="true" /> : <Circle aria-hidden="true" />}
              <span className={step.done ? 'px-done' : undefined}>
                {t(step.label)}
                {step.done && <span className="px-sr"> — {t('start.done')}</span>}
              </span>
              {!step.done && <ArrowRight aria-hidden="true" />}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
