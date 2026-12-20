import React from 'react';
import { Printer } from 'lucide-react';
import { payslips } from '../api.js';
import { t } from '../i18n.js';
import { date, money } from '../format.js';
import { PageHeader, StateView, useResource } from '../ui.jsx';
import { RecordTable } from './common.jsx';
import { PayslipDocument } from './payslip-document.jsx';

/** The signed-in person's issued paystubs. The API decides whose they are. */
export function MyPayslips({ session }) {
  const list = useResource(() => payslips.mine(), [session.organization.id]);
  return (
    <>
      <PageHeader title={t('payslips.mineTitle')} description={t('payslips.mineSubtitle')} />
      <section className="px-card">
        <StateView
          resource={list}
          isEmpty={(d) => !d.data.length}
          empty={
            <>
              <b>{t('payslips.mineEmpty')}</b>
              <span>{t('payslips.mineEmptyHint')}</span>
            </>
          }
        >
          {(data) => (
            <RecordTable
              caption={t('payslips.mineTitle')}
              href={(row) => `/my-payslips/${row.id}`}
              rows={data.data}
              columns={[
                {
                  key: 'period',
                  label: t('payslips.period'),
                  render: (s) => (
                    <>
                      <b>{t('payslips.periodValue', { start: date(s.periodStart), end: date(s.periodEnd) })}</b>
                      <small className="px-cell-sub">{s.number}</small>
                    </>
                  ),
                },
                { key: 'payDate', label: t('payslips.payDate'), render: (s) => date(s.payDate) },
                { key: 'net', label: t('payslips.net'), className: 'px-num', render: (s) => money(s.net, s.currency) },
              ]}
            />
          )}
        </StateView>
      </section>
    </>
  );
}

export function MyPayslip({ id, session }) {
  const slip = useResource(() => payslips.myOne(id), [id, session.organization.id]);
  return (
    <StateView resource={slip}>
      {(s) => (
        <>
          <PageHeader
            eyebrow={<a href="/my-payslips">{t('payslips.mineTitle')}</a>}
            title={t('payslips.detailTitle', { number: s.number })}
            actions={
              <button type="button" className="px-btn px-btn-secondary" onClick={() => window.print()}>
                <Printer aria-hidden="true" /> {t('payslips.print')}
              </button>
            }
          />
          <PayslipDocument slip={s} organization={session.organization.name} />
        </>
      )}
    </StateView>
  );
}
