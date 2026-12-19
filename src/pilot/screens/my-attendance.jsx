import React, { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { attendance } from '../api.js';
import { getLocale, t } from '../i18n.js';
import { Field, PageHeader, StateView, useResource } from '../ui.jsx';
import { RecordTable } from './common.jsx';

const FIRST_MONTH = '2020-01';
const thisMonth = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
};
const shiftMonth = (month, by) => {
  const [year, index] = month.split('-').map(Number);
  return new Date(Date.UTC(year, index - 1 + by, 1)).toISOString().slice(0, 7);
};
const monthName = (month) =>
  new Intl.DateTimeFormat(getLocale(), { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${month}-01T12:00:00Z`),
  );
const day = (value) =>
  new Intl.DateTimeFormat(getLocale(), {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(`${value}T12:00:00Z`));
/** Times are shown in the work site's timezone, not the device's. */
const time = (value, timeZone) =>
  value
    ? new Intl.DateTimeFormat(getLocale(), { timeStyle: 'short', timeZone }).format(new Date(value))
    : '—';
const duration = (minutes) =>
  minutes === null
    ? '—'
    : t('attendance.durationValue', {
        hours: Math.floor(minutes / 60),
        minutes: String(minutes % 60).padStart(2, '0'),
      });

function ShiftStatus({ shift }) {
  const [tone, key] =
    shift.review === 'pending'
      ? ['amber', 'review.pending']
      : shift.state === 'open'
        ? ['blue', 'state.open']
        : ['green', shift.review === 'approved' ? 'review.approved' : 'state.completed'];
  return (
    <span>
      <span className={`px-badge px-badge-${tone}`}>{t(`attendance.${key}`)}</span>
      {shift.outsideSite && <small className="px-cell-sub">{t('attendance.outsideSite')}</small>}
    </span>
  );
}

export default function MyAttendance({ session }) {
  const [month, setMonth] = useState(thisMonth);
  const latest = thisMonth();
  const report = useResource(() => attendance.myMonth(month), [month, session.organization.id]);
  return (
    <>
      <PageHeader title={t('attendance.title')} description={t('attendance.subtitle')} />
      <div className="px-filters px-month-nav">
        <button
          type="button"
          className="px-btn px-btn-secondary"
          aria-label={t('attendance.previousMonth')}
          disabled={month <= FIRST_MONTH}
          onClick={() => setMonth(shiftMonth(month, -1))}
        >
          <ChevronLeft aria-hidden="true" />
        </button>
        <Field label={t('attendance.month')}>
          {(p) => (
            <select {...p} value={month} onChange={(e) => setMonth(e.target.value)}>
              {monthOptions(latest, month).map((value) => (
                <option key={value} value={value}>
                  {monthName(value)}
                </option>
              ))}
            </select>
          )}
        </Field>
        <button
          type="button"
          className="px-btn px-btn-secondary"
          aria-label={t('attendance.nextMonth')}
          disabled={month >= latest}
          onClick={() => setMonth(shiftMonth(month, 1))}
        >
          <ChevronRight aria-hidden="true" />
        </button>
      </div>
      <StateView
        resource={report}
        isEmpty={(d) => !d.shifts.length}
        empty={
          <>
            <b>{t('attendance.empty', { month: monthName(month) })}</b>
            <span>{t('attendance.emptyHint')}</span>
          </>
        }
      >
        {(data) => (
          <>
            <section className="px-metrics" aria-label={t('attendance.title')}>
              {[
                ['attendance.days', data.summary.days],
                ['attendance.hours', duration(data.summary.minutes)],
                ['attendance.awaitingReview', data.summary.awaitingReview],
              ].map(([label, value]) => (
                <div key={label} className="px-metric">
                  <span>{t(label)}</span>
                  <strong>{value}</strong>
                </div>
              ))}
            </section>
            <section className="px-card">
              <RecordTable
                caption={t('attendance.title')}
                rows={data.shifts}
                columns={[
                  {
                    key: 'date',
                    label: t('attendance.date'),
                    render: (s) => (
                      <span>
                        <b>{day(s.date)}</b>
                        {s.branch && <small className="px-cell-sub">{s.branch}</small>}
                      </span>
                    ),
                  },
                  { key: 'in', label: t('attendance.checkIn'), render: (s) => time(s.checkInAt, s.timeZone) },
                  { key: 'out', label: t('attendance.checkOut'), render: (s) => time(s.checkOutAt, s.timeZone) },
                  { key: 'duration', label: t('attendance.duration'), render: (s) => duration(s.durationMinutes) },
                  { key: 'status', label: t('attendance.status'), render: (s) => <ShiftStatus shift={s} /> },
                ]}
              />
            </section>
          </>
        )}
      </StateView>
    </>
  );
}

/** The last 24 months, plus an older one if the arrows went further back. */
function monthOptions(latest, selected) {
  const months = Array.from({ length: 24 }, (_, i) => shiftMonth(latest, -i));
  return months.includes(selected) ? months : [...months, selected];
}
