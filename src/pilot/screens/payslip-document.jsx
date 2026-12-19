import React from 'react';
import { t } from '../i18n.js';
import { date, money } from '../format.js';

/** One paystub as the employee receives it; shared by the employee and payroll screens. */
export function PayslipDocument({ slip, organization }) {
  const lines = (items, title) => (
    <div className="px-table-wrap">
      <table className="px-table">
        <caption className="px-sr">{title}</caption>
        <thead>
          <tr>
            <th scope="col">{t('payslips.lineLabel')}</th>
            <th scope="col" className="px-num">{t('payslips.amount')}</th>
          </tr>
        </thead>
        <tbody>
          {items.length ? (
            items.map((line, index) => (
              <tr key={index}>
                <td data-label={t('payslips.lineLabel')}>{line.label}</td>
                <td data-label={t('payslips.amount')} className="px-num">{money(line.amount, slip.currency)}</td>
              </tr>
            ))
          ) : (
            <tr>
              <td colSpan={2}>{t('common.none')}</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
  return (
    <article className="px-card px-payslip">
      <header className="px-payslip-head">
        <div>
          <b>{organization}</b>
          <span>{t('payslips.document')}</span>
        </div>
        <div>
          <b>{slip.number}</b>
          <span>{slip.employeeName}</span>
        </div>
      </header>
      <dl className="px-dl">
        <div>
          <dt>{t('payslips.period')}</dt>
          <dd>{t('payslips.periodValue', { start: date(slip.periodStart), end: date(slip.periodEnd) })}</dd>
        </div>
        <div>
          <dt>{t('payslips.payDate')}</dt>
          <dd>{date(slip.payDate)}</dd>
        </div>
      </dl>
      <h2>{t('payslips.earnings')}</h2>
      {lines(slip.earnings ?? [], t('payslips.earnings'))}
      <h2>{t('payslips.deductions')}</h2>
      {lines(slip.deductions ?? [], t('payslips.deductions'))}
      <div className="px-totals">
        <span>{t('payslips.gross')}</span>
        <b>{money(slip.gross, slip.currency)}</b>
        <span>{t('payslips.totalDeductions')}</span>
        <b>{money(slip.totalDeductions, slip.currency)}</b>
        <span>{t('payslips.net')}</span>
        <b className="px-total">{money(slip.net, slip.currency)}</b>
      </div>
      {slip.notes && <p className="px-notes">{slip.notes}</p>}
      <p className="px-muted px-payslip-foot">{t('payslips.enteredByHr')}</p>
    </article>
  );
}
