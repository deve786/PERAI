import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { File } from 'expo-file-system';

import { EXTRACT_MODEL, getClient, hasApiKey } from '@/ai/client';

import type { ExtractedFields } from './extractOpTicketFields';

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
}

const PROMPT = `You read a photo of a hospital outpatient (OP) ticket or doctor's note. It may be printed or handwritten.
Return one JSON object with these keys. Use null for anything that is not written on the paper. Never guess or invent.
- transcript: all the text you can read, one line per line of the paper, in reading order
- opNumber: the OP / registration / UHID / token / file number, exactly as written, without its label
- date: the visit date as YYYY-MM-DD (day first on Indian papers: 17.12.26 is 2026-12-17)
- hospital: the hospital or clinic name from the letterhead
- doctor: the doctor's name (with "Dr." if written)
- department: the department or speciality if written
- complaint: the complaints or symptoms (often after "c/o" or "C/O")
- diagnosis: the diagnosis if written
- advice: the advice or medicines (often after "Adv", "Rx" or "Rx.")
- feeRupees: the fee paid as a number, if written`;

const clean = (v: unknown): string | undefined => {
  if (typeof v !== 'string') return undefined;
  const t = v.replace(/\s+/g, ' ').trim();
  return t && !/^(null|none|n\/a|-+)$/i.test(t) ? t : undefined;
};

/** Pure: turns the model's JSON text into the fields the visit form understands. */
export function parseAiTicket(raw: string): { fields: ExtractedFields; transcript: string } {
  let json: AiTicketJson = {};
  try {
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    json = JSON.parse(start >= 0 && end > start ? raw.slice(start, end + 1) : raw) as AiTicketJson;
  } catch {
    return { fields: {}, transcript: '' };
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
  return { fields, transcript: clean(json.transcript) ? String(json.transcript) : '' };
}

export const aiTicketAvailable = (): boolean => hasApiKey();

/**
 * Sends ONE photo to Google Gemini and reads it. Only ever called from a button the person
 * taps, because it leaves the phone.
 */
export async function readTicketWithAi(
  imageUri: string,
): Promise<{ fields: ExtractedFields; transcript: string }> {
  // A smaller copy is enough to read and uploads much faster.
  const ref = await ImageManipulator.manipulate(imageUri).resize({ width: 1600 }).renderAsync();
  const small = await ref.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
  const base64 = await new File(small.uri).base64();
  const response = await getClient().models.generateContent({
    model: EXTRACT_MODEL,
    contents: [{ text: PROMPT }, { inlineData: { mimeType: 'image/jpeg', data: base64 } }],
    config: { responseMimeType: 'application/json' },
  });
  return parseAiTicket(response.text ?? '');
}
