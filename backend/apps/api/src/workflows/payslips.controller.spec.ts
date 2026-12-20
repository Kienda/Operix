import { describe, expect, it } from 'vitest';
import { totalPayslip } from './payslips.controller';

const line = (label: string, amount: string) => ({ label, amount });

describe('paystub totals', () => {
  it('adds only the lines that were entered, exactly', () => {
    expect(
      totalPayslip({
        currency: 'USD',
        earnings: [line(' Base salary ', '1000.10'), line('Transport', '0.20')],
        deductions: [line('Advance', '100.30')],
      }),
    ).toEqual({
      earnings: [line('Base salary', '1000.1'), line('Transport', '0.2')],
      deductions: [line('Advance', '100.3')],
      gross: '1000.3',
      totalDeductions: '100.3',
      net: '900',
    });
  });
  it('refuses negative net pay, zero or blank lines and fractional GNF', () => {
    const base = { currency: 'GNF', earnings: [line('Salaire', '100')], deductions: [] };
    expect(() => totalPayslip({ ...base, deductions: [line('Avance', '101')] })).toThrow(
      'Deductions cannot exceed earnings',
    );
    expect(() => totalPayslip({ ...base, earnings: [line('Salaire', '0')] })).toThrow();
    expect(() => totalPayslip({ ...base, earnings: [line('  ', '10')] })).toThrow();
    expect(() => totalPayslip({ ...base, earnings: [line('Salaire', '10.5')] })).toThrow(
      'whole units',
    );
  });
});
