/**
 * Assistant tool definitions, shared by the app (which RUNS the tools on the phone) and the
 * `assistant` Edge Function (which only tells the model they exist). Keep zod-only (Deno-safe).
 */
import { z } from 'zod';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'yyyy-MM-dd');
const opt = <T extends z.ZodTypeAny>(s: T) => s.nullish();

export const RECORD_TYPES = [
  'visit',
  'document',
  'medicine',
  'lab_value',
  'vital',
  'expense',
] as const;
export type RecordType = (typeof RECORD_TYPES)[number];

export const toolArgs = {
  search_records: z.object({
    query: z.string().min(1).max(200),
    types: opt(z.array(z.enum(RECORD_TYPES))),
    date_from: opt(isoDate),
    date_to: opt(isoDate),
    limit: opt(z.number().int().min(1).max(20)),
  }),
  list_visits: z.object({
    hospital: opt(z.string().max(100)),
    doctor: opt(z.string().max(100)),
    department: opt(z.string().max(100)),
    date_from: opt(isoDate),
    date_to: opt(isoDate),
    visit_type: opt(z.enum(['op', 'follow_up', 'emergency', 'admission', 'lab_only', 'other'])),
    limit: opt(z.number().int().min(1).max(50)),
  }),
  get_visit: z.object({ visit_id: z.string().min(1).max(100) }),
  list_medicines: z.object({
    status: opt(z.enum(['active', 'completed', 'all'])),
    name: opt(z.string().max(100)),
    date_from: opt(isoDate),
    date_to: opt(isoDate),
  }),
  get_adherence: z.object({
    medicine_id: opt(z.string().max(100)),
    period: z.enum(['7d', '30d', '90d']).default('30d'),
  }),
  get_lab_values: z.object({
    test_code: opt(z.string().max(30)),
    test_name: opt(z.string().max(100)),
    date_from: opt(isoDate),
    date_to: opt(isoDate),
  }),
  get_vitals: z.object({
    type: z.enum(['bp', 'sugar', 'weight', 'spo2', 'temperature', 'pulse', 'height']),
    date_from: opt(isoDate),
    date_to: opt(isoDate),
    aggregate: opt(z.enum(['none', 'daily_avg', 'weekly_avg'])),
  }),
  get_expenses: z.object({
    group_by: z.enum(['month', 'category', 'hospital']),
    date_from: opt(isoDate),
    date_to: opt(isoDate),
  }),
  get_followups: z.object({ upcoming_only: z.boolean().default(true) }),
  get_profile_summary: z.object({}),
  list_hospitals_doctors: z.object({ kind: z.enum(['hospitals', 'doctors']) }),
} as const;

export type ToolName = keyof typeof toolArgs;
export const TOOL_NAMES = Object.keys(toolArgs) as ToolName[];

export const TOOL_DESCRIPTIONS: Record<ToolName, string> = {
  search_records:
    'Full-text search over the person’s visits (hospital, doctor, OP number, notes, diagnosis, document text, voice notes), medicines and lab tests.',
  list_visits:
    'List visits, newest first, optionally filtered by hospital, doctor, department, date range or visit type.',
  get_visit:
    'Full details of one visit: documents (with short text excerpts), medicines, expenses, follow-up.',
  list_medicines:
    'Medicines with dose pattern, dates and the visit they came from. status: active, completed (incl. stopped) or all.',
  get_adherence:
    'How many scheduled doses were taken, skipped or missed in a period, for one medicine or all.',
  get_lab_values:
    'Lab results with unit, the reference range printed on the report, flag and date. Filter by test code (e.g. HBA1C, FBS, TSH) or name.',
  get_vitals:
    'Home readings (BP, sugar, weight, SpO2, temperature, pulse, height), raw or averaged per day/week.',
  get_expenses: 'Healthcare spending totals in rupees, grouped by month, category or hospital.',
  get_followups: 'Follow-up dates with hospital and doctor.',
  get_profile_summary:
    'Age, sex, blood group, allergies and chronic conditions of the person (no name or contact details).',
  list_hospitals_doctors:
    'Hospitals (with the latest OP number there) or doctors (with department and hospital).',
};

/** Friendly status shown while a tool runs (never the raw tool name). */
export const TOOL_STATUS: Record<ToolName, string> = {
  search_records: 'Searching your records…',
  list_visits: 'Looking at your visits…',
  get_visit: 'Opening the visit…',
  list_medicines: 'Checking your medicines…',
  get_adherence: 'Checking your doses…',
  get_lab_values: 'Looking at your lab results…',
  get_vitals: 'Looking at your readings…',
  get_expenses: 'Adding up your expenses…',
  get_followups: 'Checking your follow-ups…',
  get_profile_summary: 'Reading your health profile…',
  list_hospitals_doctors: 'Looking at your hospitals and doctors…',
};

export interface ToolDefinition {
  name: ToolName;
  description: string;
  /** JSON Schema of the arguments (root object). */
  parameters: Record<string, unknown>;
}

const strip = (s: unknown): unknown => {
  if (Array.isArray(s)) return s.map(strip);
  if (s && typeof s === 'object') {
    return Object.fromEntries(
      Object.entries(s as Record<string, unknown>)
        .filter(([k]) => k !== '$schema')
        .map(([k, v]) => [k, strip(v)]),
    );
  }
  return s;
};

export function toolDefinitions(): ToolDefinition[] {
  return TOOL_NAMES.map((name) => ({
    name,
    description: TOOL_DESCRIPTIONS[name],
    parameters: strip(
      z.toJSONSchema(toolArgs[name], { io: 'input', unrepresentable: 'any' }),
    ) as Record<string, unknown>,
  }));
}

/** A ref the model must cite as [[type:id]]. */
export const REF_RE =
  /\[\[(visit|document|medicine|lab_value|vital|expense):([A-Za-z0-9_-]{1,64})\]\]/g;

export const MAX_TOOL_ROUNDS = 5;
/** ~4,000 tokens of JSON. */
export const MAX_TOOL_RESULT_CHARS = 16_000;
