import type { BillResult, OpTicketResult, PrescriptionResult } from '@shared/schemas';

import { EXPENSE_CATEGORIES, type ExpenseCategory } from '@cv/db/schema';
import { newId } from '@cv/lib/ids';

import { followUpFromParsed, type FollowUpSuggestion } from '../visits/followUp';
import { draftFromPrescription, type MedicineDraft } from '../medicines/model';

export type Conf = { value: string; confidence: number | null };

// ------------------------------------------------------------------ prescription
export interface PrescriptionForm {
  medicines: MedicineDraft[];
  doctorName: string;
  hospitalName: string;
  diagnosis: string;
  testsAdvised: string[];
  advice: string;
  followUp: FollowUpSuggestion | null;
  /** accept / ignore (change = pick another date in followUpDate) */
  followUpDecision: 'accept' | 'ignore';
  followUpDate: string | null;
}

export function prescriptionForm(r: PrescriptionResult, baseIso: string): PrescriptionForm {
  const followUp = followUpFromParsed(r.follow_up, baseIso);
  return {
    medicines: r.medicines.map(draftFromPrescription),
    doctorName: r.doctor_name ?? '',
    hospitalName: r.hospital_name ?? '',
    diagnosis: r.diagnosis ?? '',
    testsAdvised: r.tests_advised,
    advice: r.advice_text ?? '',
    followUp,
    followUpDecision: followUp ? 'accept' : 'ignore',
    followUpDate: followUp?.date ?? null,
  };
}

// --------------------------------------------------------------------- OP ticket
export interface OpForm {
  hospitalName: Conf;
  opNumber: Conf;
  visitDate: Conf;
  department: Conf;
  doctorName: Conf;
  fee: Conf;
}

const c = (f: { value: string | number | null; confidence: number }): Conf => ({
  value: f.value === null ? '' : String(f.value),
  confidence: f.value === null ? 0 : f.confidence,
});

export function opForm(r: OpTicketResult): OpForm {
  return {
    hospitalName: c(r.hospital_name),
    opNumber: c(r.op_number),
    visitDate: c(r.visit_date),
    department: c(r.department),
    doctorName: c(r.doctor_name),
    fee: c(r.fee_amount_rupees),
  };
}

// -------------------------------------------------------------------------- Bill
export interface BillItemDraft {
  key: string;
  description: string;
  category: ExpenseCategory;
  amount: string;
}
export interface BillForm {
  hospitalName: string;
  billDate: string | null;
  billNumber: string;
  items: BillItemDraft[];
  total: string;
}

export function billForm(r: BillResult): BillForm {
  return {
    hospitalName: r.hospital_name ?? '',
    billDate: r.bill_date,
    billNumber: r.bill_number ?? '',
    items: r.items.map((i) => ({
      key: newId(),
      description: i.description,
      category: (EXPENSE_CATEGORIES as readonly string[]).includes(i.category)
        ? i.category
        : 'other',
      amount: String(i.amount_rupees),
    })),
    total: r.total_rupees === null ? '' : String(r.total_rupees),
  };
}

export const rupeesToPaise = (s: string): number =>
  Math.round((parseFloat(s.replace(/,/g, '')) || 0) * 100);

/** Warning text when the item sum and the printed total differ by more than ₹1. */
export function billMismatch(f: BillForm): string | null {
  const total = parseFloat(f.total.replace(/,/g, ''));
  if (!Number.isFinite(total) || f.items.length === 0) return null;
  const sum = f.items.reduce((a, i) => a + rupeesToPaise(i.amount), 0) / 100;
  return Math.abs(sum - total) > 1
    ? `Items add up to ₹${sum}, but the bill total is ₹${total}. Please check.`
    : null;
}

// --------------------------------------------------------------- change counting
/** Number of fields the user changed between what the AI said and what they saved. */
export function countChanges(before: unknown, after: unknown): number {
  if (before === after) return 0;
  if (Array.isArray(before) && Array.isArray(after)) {
    const n = Math.max(before.length, after.length);
    let total = 0;
    for (let i = 0; i < n; i++)
      total += i < before.length && i < after.length ? countChanges(before[i], after[i]) : 1;
    return total;
  }
  if (before && after && typeof before === 'object' && typeof after === 'object') {
    const keys = new Set([...Object.keys(before as object), ...Object.keys(after as object)]);
    let total = 0;
    for (const k of keys) {
      if (k === 'key') continue;
      total += countChanges(
        (before as Record<string, unknown>)[k],
        (after as Record<string, unknown>)[k],
      );
    }
    return total;
  }
  return 1;
}
