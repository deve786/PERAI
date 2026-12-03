/**
 * Health records (CareVault) for Ask.
 *
 * Reads the encrypted CareVault database and hands the matching records to the
 * same retrieval the other sources use. Nothing here writes.
 */
import { sql } from 'drizzle-orm';

import { getDb } from '@cv/db/client';
import { getSetting } from '@cv/features/settings/queries';

import { joinParts, pickHealthRecords, type HealthRecord } from './healthLogic';

/** Whether PERAI's Ask may read health records. A switch in CareVault's settings. */
export async function askMayReadHealth(): Promise<boolean> {
  try {
    const db = await getDb();
    return (await getSetting(db, 'ask_include_health')) !== 'false';
  } catch {
    return false;
  }
}

const clip = (text: string | null | undefined, max: number): string | null => {
  const t = (text ?? '').replace(/\s+/g, ' ').trim();
  if (!t) return null;
  return t.length > max ? `${t.slice(0, max)}…` : t;
};

interface VisitRow {
  id: string;
  visit_date: string;
  op_number: string | null;
  department: string | null;
  visit_type: string | null;
  reason: string | null;
  diagnosis: string | null;
  notes: string | null;
  follow_up_date: string | null;
  ai_summary: string | null;
  hospital: string | null;
  place: string | null;
  doctor: string | null;
  profile: string | null;
  medicines: string | null;
  ocr: string | null;
}

interface MedicineRow {
  id: string;
  visit_id: string | null;
  name: string;
  generic_name: string | null;
  strength: string | null;
  form: string | null;
  dose_amount: string | null;
  frequency_pattern: string | null;
  food_timing: string | null;
  start_date: string | null;
  end_date: string | null;
  is_sos: number;
  is_ongoing: number;
  instructions: string | null;
  stock_count: number | null;
  status: string;
  profile: string | null;
  visit_date: string | null;
}

interface LabRow {
  id: string;
  visit_id: string | null;
  test_name_raw: string;
  value_numeric: number | null;
  value_text: string | null;
  unit: string | null;
  ref_low: number | null;
  ref_high: number | null;
  ref_text: string | null;
  flag: string;
  tested_on: string;
  lab_name: string | null;
  profile: string | null;
}

interface VitalRow {
  id: string;
  type: string;
  value_1: number;
  value_2: number | null;
  unit: string;
  context: string | null;
  measured_at: string;
  note: string | null;
  profile: string | null;
}

interface SymptomRow {
  id: string;
  symptom: string;
  severity: number;
  started_on: string | null;
  note: string | null;
  logged_at: string;
  linked_visit_id: string | null;
  profile: string | null;
}

/** Every live health record as plain text, newest first. */
export async function loadHealthRecords(): Promise<HealthRecord[]> {
  const db = await getDb();

  const visits = await db.all<VisitRow>(sql`
    SELECT v.id, v.visit_date, v.op_number, v.department, v.visit_type, v.reason, v.diagnosis,
           v.notes, v.follow_up_date, v.ai_summary,
           h.name AS hospital, h.place AS place, d.name AS doctor, p.name AS profile,
           (SELECT group_concat(coalesce(m.name, '') || ' ' || coalesce(m.generic_name, ''), ', ')
              FROM medicines m WHERE m.visit_id = v.id AND m.deleted_at IS NULL) AS medicines,
           (SELECT substr(group_concat(doc.ocr_text, ' '), 1, 1500)
              FROM documents doc WHERE doc.visit_id = v.id AND doc.deleted_at IS NULL
               AND doc.ocr_text IS NOT NULL) AS ocr
    FROM visits v
    LEFT JOIN hospitals h ON h.id = v.hospital_id
    LEFT JOIN doctors d ON d.id = v.doctor_id
    LEFT JOIN profiles p ON p.id = v.profile_id
    WHERE v.deleted_at IS NULL
    ORDER BY v.visit_date DESC LIMIT 400`);

  const medicines = await db.all<MedicineRow>(sql`
    SELECT m.id, m.visit_id, m.name, m.generic_name, m.strength, m.form, m.dose_amount,
           m.frequency_pattern, m.food_timing, m.start_date, m.end_date, m.is_sos, m.is_ongoing,
           m.instructions, m.stock_count, m.status, p.name AS profile, v.visit_date AS visit_date
    FROM medicines m
    LEFT JOIN profiles p ON p.id = m.profile_id
    LEFT JOIN visits v ON v.id = m.visit_id
    WHERE m.deleted_at IS NULL
    ORDER BY m.created_at DESC LIMIT 300`);

  const labs = await db.all<LabRow>(sql`
    SELECT l.id, l.visit_id, l.test_name_raw, l.value_numeric, l.value_text, l.unit, l.ref_low,
           l.ref_high, l.ref_text, l.flag, l.tested_on, l.lab_name, p.name AS profile
    FROM lab_values l LEFT JOIN profiles p ON p.id = l.profile_id
    WHERE l.deleted_at IS NULL
    ORDER BY l.tested_on DESC LIMIT 400`);

  const vitals = await db.all<VitalRow>(sql`
    SELECT x.id, x.type, x.value_1, x.value_2, x.unit, x.context, x.measured_at, x.note,
           p.name AS profile
    FROM vitals x LEFT JOIN profiles p ON p.id = x.profile_id
    WHERE x.deleted_at IS NULL
    ORDER BY x.measured_at DESC LIMIT 200`);

  const symptoms = await db.all<SymptomRow>(sql`
    SELECT s.id, s.symptom, s.severity, s.started_on, s.note, s.logged_at, s.linked_visit_id,
           p.name AS profile
    FROM symptom_entries s LEFT JOIN profiles p ON p.id = s.profile_id
    WHERE s.deleted_at IS NULL
    ORDER BY s.logged_at DESC LIMIT 100`);

  const records: HealthRecord[] = [];

  for (const v of visits) {
    const reason = clip(v.reason, 300);
    const diagnosis = clip(v.diagnosis, 300);
    const notes = clip(v.notes, 500);
    const meds = clip(v.medicines, 300);
    const summary = clip(v.ai_summary, 400);
    const ocr = clip(v.ocr, 900);
    records.push({
      id: v.id,
      kind: 'visit',
      visitId: v.id,
      title: joinParts([v.hospital, v.doctor]) || 'Hospital visit',
      date: v.visit_date,
      text: joinParts([
        `Visit on ${v.visit_date}`,
        v.profile && `for ${v.profile}`,
        v.hospital && `at ${v.hospital}${v.place ? ` (${v.place})` : ''}`,
        v.doctor && `with ${v.doctor}`,
        v.department && `department ${v.department}`,
        v.visit_type && `type ${v.visit_type}`,
        v.op_number && `OP number ${v.op_number}`,
        reason && `reason: ${reason}`,
        diagnosis && `diagnosis: ${diagnosis}`,
        notes && `notes: ${notes}`,
        v.follow_up_date && `follow-up on ${v.follow_up_date}`,
        meds && `medicines prescribed: ${meds}`,
        summary && `summary: ${summary}`,
        ocr && `text read from the papers: ${ocr}`,
      ]),
    });
  }

  for (const m of medicines) {
    const state = m.status === 'active' ? (m.is_ongoing ? 'active, ongoing' : 'active') : m.status;
    const instructions = clip(m.instructions, 200);
    records.push({
      id: m.id,
      kind: 'medicine',
      visitId: m.visit_id,
      title: `${m.name}${m.strength ? ` ${m.strength}` : ''}`,
      date: m.start_date ?? m.visit_date,
      text: joinParts([
        `Medicine ${m.name}${m.strength ? ` ${m.strength}` : ''}`,
        m.generic_name && `generic ${m.generic_name}`,
        m.profile && `for ${m.profile}`,
        m.form && `form ${m.form}`,
        m.dose_amount && `dose ${m.dose_amount}`,
        m.frequency_pattern && `pattern ${m.frequency_pattern}`,
        m.food_timing && m.food_timing !== 'any' && `taken ${m.food_timing.replace(/_/g, ' ')}`,
        m.is_sos ? 'only when needed' : null,
        `status ${state}`,
        m.start_date && `from ${m.start_date}`,
        m.end_date && `until ${m.end_date}`,
        typeof m.stock_count === 'number' && `${m.stock_count} left`,
        instructions && `instructions: ${instructions}`,
        m.visit_date && `prescribed at the visit on ${m.visit_date}`,
      ]),
    });
  }

  for (const l of labs) {
    const value = l.value_numeric !== null ? `${l.value_numeric}${l.unit ? ` ${l.unit}` : ''}` : l.value_text;
    const range =
      l.ref_low !== null || l.ref_high !== null
        ? `reference ${l.ref_low ?? '…'} to ${l.ref_high ?? '…'}`
        : l.ref_text && `reference ${l.ref_text}`;
    records.push({
      id: l.id,
      kind: 'lab',
      visitId: l.visit_id,
      title: l.test_name_raw,
      date: l.tested_on,
      text: joinParts([
        `Lab result ${l.test_name_raw}`,
        value && `value ${value}`,
        range,
        l.flag && l.flag !== 'unknown' && `flagged ${l.flag}`,
        `tested on ${l.tested_on}`,
        l.lab_name && `at ${l.lab_name}`,
        l.profile && `for ${l.profile}`,
      ]),
    });
  }

  for (const x of vitals) {
    const reading = x.value_2 !== null ? `${x.value_1}/${x.value_2}` : `${x.value_1}`;
    const note = clip(x.note, 150);
    records.push({
      id: x.id,
      kind: 'vital',
      visitId: null,
      title: `${x.type.replace(/_/g, ' ')} ${reading} ${x.unit}`,
      date: x.measured_at,
      text: joinParts([
        `Vital ${x.type.replace(/_/g, ' ')} ${reading} ${x.unit}`,
        x.context && `(${x.context.replace(/_/g, ' ')})`,
        `measured ${x.measured_at}`,
        x.profile && `for ${x.profile}`,
        note && `note: ${note}`,
      ]),
    });
  }

  for (const s of symptoms) {
    const note = clip(s.note, 200);
    records.push({
      id: s.id,
      kind: 'symptom',
      visitId: s.linked_visit_id,
      title: s.symptom,
      date: s.logged_at,
      text: joinParts([
        `Symptom ${s.symptom}`,
        `severity ${s.severity} of 5`,
        s.started_on && `since ${s.started_on}`,
        `logged ${s.logged_at}`,
        s.profile && `for ${s.profile}`,
        note && `note: ${note}`,
      ]),
    });
  }

  return records;
}

/** The health records worth putting in front of the model for this question. */
export async function searchHealthRecords(question: string, limit = 14): Promise<HealthRecord[]> {
  if (!(await askMayReadHealth())) return [];
  const records = await loadHealthRecords();
  return pickHealthRecords(question, records, limit);
}
