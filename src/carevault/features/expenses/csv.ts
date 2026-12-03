import { EXPENSE_CATEGORY_LABEL } from './labels';
import type { ExpenseCategory } from '@cv/db/schema';

export interface ExpenseCsvRow {
  paidOn: string;
  hospital: string | null;
  doctor: string | null;
  opNumber: string | null;
  category: ExpenseCategory;
  /** paise */
  amount: number;
  note: string | null;
}

/** 123450 -> "1234.50" using integer maths (CSV keeps plain numbers for spreadsheets). */
export function paiseToDecimalString(paise: number): string {
  const sign = paise < 0 ? '-' : '';
  const abs = Math.abs(Math.round(paise));
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

/** RFC 4180 escaping: wrap in quotes when needed and double embedded quotes. */
export function csvCell(value: string | null | undefined): string {
  const s = value ?? '';
  // Neutralise spreadsheet formulas in user-entered text.
  const safe = /^[=+\-@]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export const CSV_HEADER = [
  'Date',
  'Hospital',
  'Doctor',
  'OP number',
  'Category',
  'Amount (INR)',
  'Note',
];

export function buildExpensesCsv(rows: ExpenseCsvRow[]): string {
  const lines = [CSV_HEADER.join(',')];
  for (const r of rows) {
    lines.push(
      [
        csvCell(r.paidOn),
        csvCell(r.hospital),
        csvCell(r.doctor),
        csvCell(r.opNumber),
        csvCell(EXPENSE_CATEGORY_LABEL[r.category]),
        paiseToDecimalString(r.amount),
        csvCell(r.note),
      ].join(','),
    );
  }
  const total = rows.reduce((t, r) => t + r.amount, 0);
  lines.push(['', '', '', '', 'Total', paiseToDecimalString(total), ''].join(','));
  return lines.join('\r\n') + '\r\n';
}
