/**
 * Shared between the app and the Supabase Edge Function (`supabase/functions/parse-document`).
 * Keep this file dependency-free apart from zod so Deno can import it as well.
 */
import { z } from 'zod';

import { PROVIDERS } from './models.ts';

export const DOC_TYPE_HINTS = [
  'op_ticket',
  'prescription',
  'lab_report',
  'bill',
  'unknown',
] as const;
export type DocTypeHint = (typeof DOC_TYPE_HINTS)[number];

const confidence = z.number().min(0).max(1);
const str = z.string().nullable().default(null);
const num = z.number().nullable().default(null);

/** Value plus how sure the model is about it. */
const field = <T extends z.ZodTypeAny>(inner: T) =>
  z.object({ value: inner.nullable().default(null), confidence: confidence.default(0) });

export const SLOT_VALUES = ['morning', 'afternoon', 'evening', 'night'] as const;
export const FOOD_VALUES = [
  'before_food',
  'after_food',
  'with_food',
  'empty_stomach',
  'any',
] as const;
export const FORM_VALUES = [
  'tablet',
  'capsule',
  'syrup',
  'injection',
  'drops',
  'ointment',
  'inhaler',
  'sachet',
  'other',
] as const;
export const LAB_FLAG_VALUES = ['low', 'normal', 'high', 'abnormal', 'unknown'] as const;
export const BILL_CATEGORIES = [
  'consultation',
  'medicine',
  'lab',
  'scan',
  'admission',
  'procedure',
  'other',
] as const;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

// ------------------------------------------------------------------ OP ticket
export const opTicketResultSchema = z.object({
  hospital_name: field(z.string()),
  op_number: field(z.string()),
  visit_date: field(isoDate),
  department: field(z.string()),
  doctor_name: field(z.string()),
  fee_amount_rupees: field(z.number().nonnegative()),
  patient_age_text: field(z.string()),
});
export type OpTicketResult = z.infer<typeof opTicketResultSchema>;

// ---------------------------------------------------------------- Prescription
export const prescriptionMedicineSchema = z.object({
  name: z.string().min(1),
  strength: str,
  form: z.enum(FORM_VALUES).nullable().default(null),
  dose_amount: str,
  frequency_pattern: str,
  slots: z.array(z.enum(SLOT_VALUES)).default([]),
  food_timing: z.enum(FOOD_VALUES).nullable().default(null),
  duration_days: z.number().int().positive().nullable().default(null),
  is_sos: z.boolean().default(false),
  instructions: str,
  confidence: confidence.default(0),
});
export type PrescriptionMedicine = z.infer<typeof prescriptionMedicineSchema>;

export const prescriptionResultSchema = z.object({
  doctor_name: str,
  hospital_name: str,
  date: isoDate.nullable().default(null),
  diagnosis: str,
  medicines: z.array(prescriptionMedicineSchema).default([]),
  follow_up: z
    .object({
      after_days: z.number().int().positive().nullable().default(null),
      date: isoDate.nullable().default(null),
      text_as_written: str,
    })
    .nullable()
    .default(null),
  tests_advised: z.array(z.string()).default([]),
  advice_text: str,
});
export type PrescriptionResult = z.infer<typeof prescriptionResultSchema>;

// ------------------------------------------------------------------ Lab report
export const labTestResultSchema = z.object({
  test_name: z.string().min(1),
  value: z.union([z.number(), z.string()]).nullable().default(null),
  unit: str,
  ref_range_text: str,
  ref_low: num,
  ref_high: num,
  flag: z.enum(LAB_FLAG_VALUES).default('unknown'),
  confidence: confidence.default(0),
});
export type LabTestResult = z.infer<typeof labTestResultSchema>;

export const labReportResultSchema = z.object({
  lab_name: str,
  report_date: isoDate.nullable().default(null),
  tests: z.array(labTestResultSchema).default([]),
});
export type LabReportResult = z.infer<typeof labReportResultSchema>;

// ------------------------------------------------------------------------ Bill
export const billItemSchema = z.object({
  description: z.string(),
  category: z.enum(BILL_CATEGORIES).default('other'),
  amount_rupees: z.number().nonnegative(),
});
export const billResultSchema = z.object({
  hospital_name: str,
  bill_date: isoDate.nullable().default(null),
  bill_number: str,
  items: z.array(billItemSchema).default([]),
  total_rupees: num,
});
export type BillResult = z.infer<typeof billResultSchema>;

// -------------------------------------------------------------------- Envelope
export const parseRequestSchema = z.object({
  doc_type_hint: z.enum(DOC_TYPE_HINTS).default('unknown'),
  ocr_text: z.string().max(20_000),
  image_base64: z.string().max(2_800_000).nullable().default(null),
  locale: z.string().default('en-IN'),
  today: isoDate,
  /** Optional choice from Settings; the server checks it against the model catalog. */
  provider: z.enum(PROVIDERS).nullable().default(null),
  model: z.string().max(80).nullable().default(null),
  known_hospitals: z.array(z.string()).max(200).default([]),
  known_doctors: z.array(z.string()).max(200).default([]),
});
export type ParseRequest = z.infer<typeof parseRequestSchema>;

export const PARSED_DOC_TYPES = [
  'op_ticket',
  'prescription',
  'lab_report',
  'bill',
  'unknown',
] as const;
export type ParsedDocType = (typeof PARSED_DOC_TYPES)[number];

export const parseResponseSchema = z.discriminatedUnion('doc_type', [
  z.object({
    doc_type: z.literal('op_ticket'),
    confidence,
    data: opTicketResultSchema,
    warnings: z.array(z.string()).default([]),
  }),
  z.object({
    doc_type: z.literal('prescription'),
    confidence,
    data: prescriptionResultSchema,
    warnings: z.array(z.string()).default([]),
  }),
  z.object({
    doc_type: z.literal('lab_report'),
    confidence,
    data: labReportResultSchema,
    warnings: z.array(z.string()).default([]),
  }),
  z.object({
    doc_type: z.literal('bill'),
    confidence,
    data: billResultSchema,
    warnings: z.array(z.string()).default([]),
  }),
  z.object({
    doc_type: z.literal('unknown'),
    confidence,
    data: z.object({}).default({}),
    warnings: z.array(z.string()).default([]),
  }),
]);
export type ParseResponse = z.infer<typeof parseResponseSchema>;

/** Parses a response, returning null when the model output does not match the schema. */
export function safeParseResponse(raw: unknown): ParseResponse | null {
  const r = parseResponseSchema.safeParse(raw);
  return r.success ? r.data : null;
}
