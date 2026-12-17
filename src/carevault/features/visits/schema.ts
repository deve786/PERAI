import { z } from 'zod';

import { DOCUMENT_TYPES, EXPENSE_CATEGORIES, VISIT_TYPES, type DocumentType } from '@cv/db/schema';
import { todayIso } from '@cv/lib/dates';

import { checkDraft, type MedicineDraft } from '../medicines/model';

/** A document in the form: either already stored (edit) or a fresh pick waiting to be saved. */
export const docDraftSchema = z.object({
  key: z.string(),
  /** Set for documents already in the DB. */
  existingId: z.string().nullable(),
  /** file:// URI to display (stored file or temp pick). */
  uri: z.string(),
  mimeType: z.string(),
  type: z.enum(DOCUMENT_TYPES),
  ocrText: z.string().nullable(),
});

export const expenseDraftSchema = z.object({
  key: z.string(),
  category: z.enum(EXPENSE_CATEGORIES),
  /** paise; null while the row is still empty (dropped on save) */
  amount: z.number().int().nonnegative().nullable(),
});

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Select a date');
const text = z.string().trim();

export const visitFormSchema = z
  .object({
    profileId: z.string().min(1, 'Select a profile'),
    visitDate: isoDate,
    hospitalId: z.string().nullable(),
    doctorId: z.string().nullable(),
    opNumber: text,
    department: text,
    visitType: z.enum(VISIT_TYPES),
    reason: text,
    diagnosis: text,
    notes: text,
    followUpDate: isoDate.nullable(),
    docs: z.array(docDraftSchema),
    expenses: z.array(expenseDraftSchema),
    tags: z.array(z.string().trim().min(1)),
    /** Medicines read from the paper (or added by hand) that are saved with this visit. */
    medicines: z.array(z.custom<MedicineDraft>()),
    /** Set when this visit is the follow-up of an earlier one ("Mark follow-up done"). */
    parentVisitId: z.string().nullable(),
  })
  .superRefine((v, ctx) => {
    v.medicines.forEach((m, i) => {
      const err = checkDraft(m).errors[0];
      if (err)
        ctx.addIssue({
          code: 'custom',
          path: ['medicines', i],
          message: `${m.name || 'Medicine'}: ${err}`,
        });
    });
  });

export type VisitFormValues = z.infer<typeof visitFormSchema>;
export type DocDraft = z.infer<typeof docDraftSchema>;
export type ExpenseDraft = z.infer<typeof expenseDraftSchema>;

export function emptyVisitForm(profileId: string): VisitFormValues {
  return {
    profileId,
    visitDate: todayIso(),
    hospitalId: null,
    doctorId: null,
    opNumber: '',
    department: '',
    visitType: 'op',
    reason: '',
    diagnosis: '',
    notes: '',
    followUpDate: null,
    docs: [],
    expenses: [],
    tags: [],
    medicines: [],
    parentVisitId: null,
  };
}

/** First scan defaults to OP ticket, the next to prescription, then "other". */
export function defaultDocType(existing: readonly { type: DocumentType }[]): DocumentType {
  if (!existing.some((d) => d.type === 'op_ticket')) return 'op_ticket';
  if (!existing.some((d) => d.type === 'prescription')) return 'prescription';
  return 'other';
}
