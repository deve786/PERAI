import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { File } from 'expo-file-system';

import { EXTRACT_MODEL, getClient, hasApiKey } from '@/ai/client';

import { draftFromPrescription } from '../medicines/model';
import { normalizeForm, parseDuration } from '../medicines/shorthand';
import type { ExtractedFields } from './extractOpTicketFields';

/** A general, not-on-the-paper idea for the complaint. Never saved unless the person adds it. */
export interface Suggestion {
  name: string;
  why: string;
}

/** What the AI is asked to return for a hospital paper. Every key may be null. */
export interface AiTicketJson {
  transcript?: string | null;
  opNumber?: string | null;
  date?: string | null;
  hospital?: string | null;
  doctor?: string | null;
  department?: string | null;
  complaint?: string | null;
  diagnosis?: string | null;
  advice?: string | null;
  feeRupees?: number | null;
  medicines?:
    | {
        name?: string | null;
        strength?: string | null;
        frequency?: string | null;
        days?: number | null;
        instructions?: string | null;
        form?: string | null;
        usualUse?: string | null;
      }[]
    | null;
  suggestions?: { name?: string | null; why?: string | null }[] | null;
}

const PROMPT = `You read a photo of a hospital outpatient (OP) ticket or doctor's note. It may be printed or handwritten.
Return one JSON object with these keys. Use null for anything that is not written on the paper. Never guess or invent a value, except in "suggestions" below.
- transcript: all the text you can read, one line per line of the paper, in reading order
- opNumber: the OP / registration / UHID / token / file number, exactly as written, without its label
- date: the visit date as YYYY-MM-DD (day first on Indian papers: 17.12.26 is 2026-12-17)
- hospital: the hospital or clinic name from the letterhead
- doctor: the doctor's name (with "Dr." if written)
- department: the department or speciality if written
- complaint: the complaints or symptoms (often after "c/o" or "C/O")
- diagnosis: the diagnosis if written
- advice: the advice or medicines (often after "Adv", "Rx" or "Rx.")
- feeRupees: the fee paid as a number, if written
- medicines: a list with one object per medicine written (after "Rx", "Adv" or a "T." / "Tab." / "Cap." / "Syp." mark), each with
  name (brand as written, without the Tab/Cap word), strength (e.g. "500 mg", or null), frequency (as written, e.g. "1-1-1", "BD", "SOS"),
  days (number of days, or null), instructions (e.g. "after food", or null),
  form ("tablet" if written T., T-, Tab or Tablet; "capsule", "syrup", "injection", "drops", "ointment", or null) and
  usualUse (what that medicine is usually used for, in 2 to 5 words, or null).
  Use [] if none are written.
- suggestions: up to 3 GENERIC (not brand) medicine names that are commonly used for the complaint, as general information only,
  each as {"name": ..., "why": ...} with why in a few words. Names only, never doses. These are NOT on the paper. Use [] if the
  complaint is unclear, or if it sounds serious or needs a doctor's examination.`;

const clean = (v: unknown): string | undefined => {
  if (typeof v !== 'string') return undefined;
  const t = v.replace(/\s+/g, ' ').trim();
  return t && !/^(null|none|n\/a|-+)$/i.test(t) ? t : undefined;
};

/** Pure: turns the model's JSON text into the fields the visit form understands. */
export function parseAiTicket(raw: string): {
  fields: ExtractedFields;
  transcript: string;
  suggestions: Suggestion[];
} {
  let json: AiTicketJson = {};
  try {
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    json = JSON.parse(start >= 0 && end > start ? raw.slice(start, end + 1) : raw) as AiTicketJson;
  } catch {
    return { fields: {}, transcript: '', suggestions: [] };
  }
  const fields: ExtractedFields = {};
  const op = clean(json.opNumber);
  if (op) fields.opNumber = op.slice(0, 40);
  const date = clean(json.date);
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date)))
    fields.date = date;
  const hospital = clean(json.hospital);
  if (hospital) fields.hospitalName = hospital;
  const doctor = clean(json.doctor);
  if (doctor) fields.doctorName = /^dr\b/i.test(doctor) ? doctor : `Dr. ${doctor}`;
  const department = clean(json.department);
  if (department) fields.department = department;
  const complaint = clean(json.complaint);
  if (complaint) fields.reason = complaint.slice(0, 500);
  const diagnosis = clean(json.diagnosis);
  if (diagnosis) fields.diagnosis = diagnosis.slice(0, 500);
  const advice = clean(json.advice);
  if (advice) fields.notes = advice.slice(0, 500);
  const fee = typeof json.feeRupees === 'number' ? Math.round(json.feeRupees * 100) : 0;
  if (fee > 0 && fee <= 10_000_000) fields.feePaise = fee;
  const meds = (Array.isArray(json.medicines) ? json.medicines : [])
    .map((m) => {
      const name = clean(m?.name);
      if (!name) return null;
      const freq = clean(m?.frequency);
      const instructions = clean(m?.instructions);
      const days =
        typeof m?.days === 'number' && m.days > 0
          ? Math.round(m.days)
          : parseDuration(`${freq ?? ''} ${instructions ?? ''}`);
      const formWord = clean(m?.form)?.toLowerCase();
      const form = formWord && formWord !== 'null' ? normalizeForm(formWord) : null;
      const draft = draftFromPrescription({
        name,
        strength: clean(m?.strength) ?? null,
        form: form === 'other' ? null : form,
        dose_amount: null,
        frequency_pattern: freq ?? null,
        slots: [],
        food_timing: null,
        duration_days: days,
        is_sos: false,
        instructions: instructions ?? null,
        // Handwriting: always flagged "please check".
        confidence: 0.5,
      });
      const usual = clean(m?.usualUse);
      return {
        ...draft,
        name: draft.name.charAt(0).toUpperCase() + draft.name.slice(1),
        hint: usual ? `Usually used for: ${usual}. Check it fits your visit.` : null,
      };
    })
    .filter((m): m is NonNullable<typeof m> => m !== null)
    .slice(0, 12);
  if (meds.length > 0) fields.medicines = meds;
  const written = new Set(meds.map((m) => m.name.toLowerCase()));
  const suggestions: Suggestion[] = (Array.isArray(json.suggestions) ? json.suggestions : [])
    .map((x) => ({ name: clean(x?.name), why: clean(x?.why) ?? '' }))
    .filter((x): x is Suggestion => !!x.name && !written.has(x.name.toLowerCase()))
    .slice(0, 3);
  return { fields, transcript: clean(json.transcript) ? String(json.transcript) : '', suggestions };
}

/** Pure: the reason is context for blurry words only, never a source of medicines. */
export function promptWithReason(reason?: string): string {
  const r = reason?.replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!r) return PROMPT;
  return `${PROMPT}

Context: the visit was for "${r}". Use this ONLY to choose between possible readings of an unclear handwritten word. Never add a medicine that is not written on the paper, and never change a name that is clearly legible. If a medicine name or strength is unclear, give your best reading of what is written.`;
}

export const aiTicketAvailable = (): boolean => hasApiKey();

/**
 * Sends ONE photo to Google Gemini and reads it. Only ever called from a button the person
 * taps, because it leaves the phone.
 */
export async function readTicketWithAi(
  imageUri: string,
  /** What the visit was for (e.g. the reason typed in). Only used to settle unclear handwriting. */
  visitReason?: string,
): Promise<{ fields: ExtractedFields; transcript: string; suggestions: Suggestion[] }> {
  // A smaller copy is enough to read and uploads much faster.
  const ref = await ImageManipulator.manipulate(imageUri).resize({ width: 1600 }).renderAsync();
  const small = await ref.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
  const base64 = await new File(small.uri).base64();
  const response = await getClient().models.generateContent({
    model: EXTRACT_MODEL,
    contents: [
      { text: promptWithReason(visitReason) },
      { inlineData: { mimeType: 'image/jpeg', data: base64 } },
    ],
    config: { responseMimeType: 'application/json' },
  });
  return parseAiTicket(response.text ?? '');
}
