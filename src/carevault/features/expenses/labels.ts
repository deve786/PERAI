import type { ExpenseCategory } from '@cv/db/schema';

/** Pure copy of the category labels (no icon imports) so CSV/export code stays testable. */
export const EXPENSE_CATEGORY_LABEL: Record<ExpenseCategory, string> = {
  consultation: 'Consultation',
  medicine: 'Medicine',
  lab: 'Lab',
  scan: 'Scan',
  admission: 'Admission',
  procedure: 'Procedure',
  other: 'Other',
};
