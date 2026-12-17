import { parseRupeesToPaise } from '@cv/lib/money';

import { findMedicinesInText } from '../medicines/fromText';
import type { MedicineDraft } from '../medicines/model';

export interface KnownHospital {
  id: string;
  name: string;
}

export interface KnownDoctor {
  id: string;
  name: string;
  hospitalId: string | null;
}

export interface ExtractedFields {
  /** Hospital/patient registration number (OP No, UHID, Reg No, MRD No …). */
  opNumber?: string;
  /** ISO date yyyy-MM-dd. */
  date?: string;
  /** A saved hospital that matched the ticket text. */
  hospitalId?: string;
  /** Hospital name suggested from the text (only when no saved hospital matched). */
  hospitalName?: string;
  /** A saved doctor that matched the ticket text. */
  doctorId?: string;
  /** Doctor name suggested from the text (only when no saved doctor matched). */
  doctorName?: string;
  department?: string;
  /** Printed clinical text (only from labelled lines such as "C/O:", "Diagnosis:", "Advice:"). */
  reason?: string;
  diagnosis?: string;
  notes?: string;
  /** Fee / amount in paise. */
  feePaise?: number;
  /** Medicines written on the paper, one per line (Tab/Cap/Syp… or a 1-0-1 dose). */
  medicines?: MedicineDraft[];
}

// ---------------------------------------------------------------- OP number

/** Label priority: an explicit "OP No" beats UHID, which beats Reg/MRD numbers. */
const OP_LABELS: RegExp[] = [
  /\bO\.?\s?P\.?\s*(?:No|Num(?:ber)?|#|ID)\b\.?/i,
  /\bO\.?\s?P\.?\s*[:#]/i,
  /\bUHID\b\.?/i,
  /\bReg(?:istration|n)?\.?\s*(?:No|Num(?:ber)?|#)\b\.?/i,
  /\bMRD\s*(?:No|Num(?:ber)?|#)?\b\.?/i,
];

/** An id must contain a digit; letters, digits, "-" and "/" are allowed inside it. */
const ID_AFTER_LABEL = /^[\s:.\-#=]*([A-Z0-9][A-Z0-9/\-]{1,24})/i;

function findOpNumber(text: string): string | undefined {
  for (const label of OP_LABELS) {
    const re = new RegExp(label.source, 'gi');
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      const rest = text.slice(m.index + m[0].length);
      const id = ID_AFTER_LABEL.exec(rest)?.[1];
      // Skip captured words such as "No" / "Date"; a real id has a digit.
      if (id && /\d/.test(id)) return id.replace(/[-/]+$/, '').toUpperCase();
    }
  }
  return undefined;
}

// --------------------------------------------------------------------- Date

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

const pad = (n: number): string => String(n).padStart(2, '0');

function toIso(day: number, month: number, year: number): string | undefined {
  const y = year < 100 ? 2000 + year : year;
  const d = new Date(y, month - 1, day);
  const valid = d.getFullYear() === y && d.getMonth() === month - 1 && d.getDate() === day;
  return valid && y >= 1990 && y <= 2100 ? `${y}-${pad(month)}-${pad(day)}` : undefined;
}

const NUMERIC_DATE = /\b(\d{1,2})\s*[/.\-]\s*(\d{1,2})\s*[/.\-]\s*(\d{4}|\d{2})\b/g;
const NAMED_DATE = /\b(\d{1,2})(?:st|nd|rd|th)?[\s\-.,/]*([A-Za-z]{3,9})[\s\-.,/]*(\d{4}|\d{2})\b/g;

function datesInLine(line: string): string[] {
  const found: { index: number; iso: string }[] = [];
  for (const m of line.matchAll(NUMERIC_DATE)) {
    const iso = toIso(Number(m[1]), Number(m[2]), Number(m[3]));
    if (iso) found.push({ index: m.index ?? 0, iso });
  }
  for (const m of line.matchAll(NAMED_DATE)) {
    const month = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) + 1;
    if (month === 0) continue;
    const iso = toIso(Number(m[1]), month, Number(m[3]));
    if (iso) found.push({ index: m.index ?? 0, iso });
  }
  return found.sort((a, b) => a.index - b.index).map((f) => f.iso);
}

const BIRTH_LINE = /\b(?:DOB|D\.O\.B|birth|age)\b/i;
const DATE_LABEL_LINE = /\b(?:date|dt|visit|reg(?:istration)?|appointment)\b/i;

function findDate(lines: string[]): string | undefined {
  const candidates = lines
    .filter((l) => !BIRTH_LINE.test(l))
    .map((l) => ({ line: l, dates: datesInLine(l) }))
    .filter((c) => c.dates.length > 0);
  const labelled = candidates.find((c) => DATE_LABEL_LINE.test(c.line));
  return (labelled ?? candidates[0])?.dates[0];
}

// ----------------------------------------------------------------- Hospital

const GENERIC_WORDS = new Set([
  'hospital',
  'hospitals',
  'the',
  'of',
  'and',
  'medical',
  'centre',
  'center',
  'clinic',
  'health',
  'care',
  'govt',
  'government',
  'general',
  'dr',
  'pvt',
  'ltd',
  'private',
]);

const tokens = (s: string): string[] =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

/** Levenshtein distance ≤ 1 (cheap OCR-typo tolerance for words of 5+ letters). */
function nearlyEqual(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.length < 5 || b.length < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1);
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}

function hospitalScore(hospitalName: string, lineTokens: string[]): number {
  const all = tokens(hospitalName);
  const key = all.filter((t) => !GENERIC_WORDS.has(t));
  const wanted = key.length > 0 ? key : all;
  if (wanted.length === 0) return 0;
  const hits = wanted.filter((w) => lineTokens.some((t) => nearlyEqual(w, t))).length;
  return hits / wanted.length;
}

// Includes common OCR confusions (0 for O, 1/l for I) and other institution words.
const HOSPITAL_WORD =
  /\b(?:H[O0]SP[I1L]TALS?|MEDICAL|CLINIC|POLYCLINIC|HEALTH|CENTRE|CENTER|NURSING\s+HOME|DISPENSARY|INSTITUTE|SCIENCES|COLLEGE|PHC|CHC)\b/i;
const SMALL_WORDS = new Set(['of', 'and', 'the', 'for', '&', 'at', 'in']);

/** A plausible hospital title: short, no label colon, and ALL CAPS or Title Case. */
function looksLikeHospitalName(line: string): boolean {
  if (!HOSPITAL_WORD.test(line) || /[:@]|\d{4,}/.test(line)) return false;
  const words = line.split(/\s+/);
  if (words.length < 2 || words.length > 9) return false;
  const letters = line.replace(/[^A-Za-z]/g, '');
  if (letters.length < 6) return false;
  if (line === line.toUpperCase()) return true;
  return words.every((w) => {
    const clean = w.replace(/[^A-Za-z&]/g, '');
    return !clean || SMALL_WORDS.has(clean.toLowerCase()) || /^[A-Z]/.test(clean);
  });
}

const cleanHospitalName = (l: string): string =>
  l
    .replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9.)]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

function findHospital(
  lines: string[],
  known: KnownHospital[],
): Pick<ExtractedFields, 'hospitalId' | 'hospitalName'> {
  // The name may be split over two printed lines, so also try consecutive pairs.
  const candidates = [...lines, ...lines.slice(0, -1).map((l, i) => `${l} ${lines[i + 1]}`)];
  let best: { id: string; score: number } | undefined;
  for (const h of known) {
    for (const line of candidates) {
      const score = hospitalScore(h.name, tokens(line));
      if (score >= 0.99 || (score >= 0.75 && score > (best?.score ?? 0))) {
        if (!best || score > best.score) best = { id: h.id, score };
      }
    }
  }
  if (best) return { hospitalId: best.id };

  const name = bestHospitalName(lines);
  return name ? { hospitalName: name } : {};
}

/** Designation / department lines that mention a college or hospital but are not the letterhead. */
const NOT_LETTERHEAD =
  /^(?:dep\w*\.?\s+of\b|former\b|past\b|prof\b|professor\b|asst\b|assoc\w*\b|consultant\b|physician\b|senior\b|junior\b|visiting\b|referred\b|reg\b|member\b|fellow\b)/i;
const NAME_START =
  /^(?:institute|hospital|clinic|polyclinic|centre|center|nursing\s+home|medical\s+(?:centre|center|college))\b/i;
const EMBEDDED_START = /\b(?:Institute|Hospital|Clinic|Polyclinic|Centre|Center)\s+(?:of|for)\b/;

/** Short continuation line of a name ("Allergy & Asthma Research"): no digits, commas or labels. */
function isNameContinuation(line: string | undefined): boolean {
  if (!line) return false;
  const words = line.split(/\s+/);
  if (words.length < 2 || words.length > 6) return false;
  if (
    /[\d,:@]/.test(line) ||
    NOT_LETTERHEAD.test(line) ||
    /\b(?:junction|road|street|tel|mob|email|www)\b/i.test(line)
  )
    return false;
  return words.every((w) => {
    const clean = w.replace(/[^A-Za-z&]/g, '');
    return !clean || SMALL_WORDS.has(clean.toLowerCase()) || /^[A-Z]/.test(clean);
  });
}

function bestHospitalName(lines: string[]): string | undefined {
  type Cand = { text: string; score: number; index: number };
  const cands: Cand[] = [];
  lines.forEach((raw, index) => {
    let line = raw;
    // "Prof. Dr. X Institute of Y" read as one line: keep only the institution part.
    const emb = EMBEDDED_START.exec(line);
    if (emb && emb.index > 0 && /\b(?:Dr|Prof)\b/i.test(line.slice(0, emb.index))) {
      line = line.slice(emb.index);
    }
    if (NOT_LETTERHEAD.test(line)) return;
    const named = NAME_START.test(line);
    if (!named && !looksLikeHospitalName(line)) return;
    if (named && line.split(/\s+/).length < 2) return;
    let text = line;
    if (named && isNameContinuation(lines[index + 1])) text = `${line} ${lines[index + 1]}`;
    let score = 1;
    if (named) score += 3;
    if (/\b(?:H[O0]SP[I1L]TALS?|INSTITUTE|CLINIC|POLYCLINIC|NURSING\s+HOME)\b/i.test(text))
      score += 2;
    if (/\bCOLLEGE\b/i.test(text) && !named) score -= 1;
    if (index < 8) score += 1;
    cands.push({ text, score, index });
  });
  cands.sort((a, b) => b.score - a.score || a.index - b.index);
  return cands[0] ? cleanHospitalName(cands[0].text) : undefined;
}

// ------------------------------------------------------------------- Doctor

const QUALIFICATION =
  /^(?:MBBS|MD|MS|DNB|DM|MCh|BDS|MDS|FRCS|MRCP|MRCS|DGO|DCH|DO|DLO|BAMS|BHMS|DMRD|FRCOG|MBBS,?)$/i;
const NAME_STOP = new Set([
  'op',
  'opd',
  'dept',
  'department',
  'date',
  'reg',
  'regn',
  'no',
  'name',
  'age',
  'fee',
  'fees',
  'sex',
  'time',
  'room',
  'hospital',
  'clinic',
  'consultation',
  'uhid',
  'mrd',
  'amount',
  'rs',
  'patient',
  'visit',
  'token',
  'id',
  'phone',
  'ph',
  'mob',
  'mobile',
]);

const titleCase = (s: string): string =>
  s.replace(
    /\b([A-Za-z])([A-Za-z']*)/g,
    (_, a: string, b: string) => a.toUpperCase() + b.toLowerCase(),
  );

/** Reads up to four name words from the text right after "Dr." / "Doctor:". */
function readName(rest: string): string | undefined {
  const parts: string[] = [];
  for (const raw of rest.trim().split(/\s+/)) {
    const tok = raw.replace(/[,;|)]+$/, '');
    const word = tok.replace(/^[(:\-.]+/, '');
    if (!word || !/^[A-Za-z][A-Za-z.']*$/.test(word)) break;
    if (QUALIFICATION.test(word) || NAME_STOP.has(word.toLowerCase().replace(/\.$/, ''))) break;
    parts.push(word);
    if (parts.length === 4 || /[,;|)]$/.test(raw)) break;
  }
  const letters = parts.join('').replace(/[^A-Za-z]/g, '');
  if (letters.length < 3) return undefined;
  return parts.join(' ');
}

const DR_TITLE = /\bDr\b\.?/i;
const DOCTOR_LABEL =
  /\b(?:doctor(?:'s)?(?:\s+name)?|consultant|consulting(?:\s+doctor)?|physician|seen\s+by|examined\s+by|attending)\b\s*[:\-]/i;

function findDoctorName(lines: string[]): string | undefined {
  for (const line of lines) {
    // "Dr. Reddy's Hospital" is a hospital letterhead, not a doctor.
    if (looksLikeHospitalName(line) && !DOCTOR_LABEL.test(line)) continue;
    const label = DOCTOR_LABEL.exec(line);
    let rest: string | undefined;
    if (label) rest = line.slice(label.index + label[0].length).replace(/^\s*Dr\b\.?/i, '');
    else {
      const m = DR_TITLE.exec(line);
      if (m) rest = line.slice(m.index + m[0].length);
    }
    const name = rest ? readName(rest) : undefined;
    if (name) return `Dr. ${name === name.toUpperCase() ? titleCase(name) : name}`;
  }
  return undefined;
}

const doctorTokens = (name: string): string[] =>
  tokens(name).filter((t) => t !== 'dr' && t !== 'doctor');

function doctorScore(known: string, lineTokens: string[]): number {
  const want = doctorTokens(known);
  if (want.length === 0) return 0;
  const hits = want.filter((w) =>
    lineTokens.some((t) => (w.length <= 2 ? t === w : nearlyEqual(w, t))),
  ).length;
  return hits / want.length;
}

function findDoctor(
  lines: string[],
  knownDoctors: KnownDoctor[],
  hospitalId: string | undefined,
): Pick<ExtractedFields, 'doctorId' | 'doctorName'> {
  const written = findDoctorName(lines);
  let best: { id: string; score: number } | undefined;
  const consider = (d: KnownDoctor, score: number) => {
    // Prefer doctors of the detected hospital when scores tie.
    const bonus = hospitalId && d.hospitalId === hospitalId ? 0.01 : 0;
    if (score >= 0.75 && (!best || score + bonus > best.score))
      best = { id: d.id, score: score + bonus };
  };
  for (const d of knownDoctors) {
    const key = doctorTokens(d.name).filter((t) => t.length >= 3);
    if (key.length === 0) continue;
    if (written) consider(d, doctorScore(d.name, tokens(written)));
    // Also scan lines that carry a "Dr" marker, or any line for multi-word doctor names.
    for (const line of lines) {
      if (DR_TITLE.test(line) || DOCTOR_LABEL.test(line) || key.length >= 2) {
        const sc = doctorScore(d.name, tokens(line));
        if (sc >= 0.99) consider(d, sc);
      }
    }
  }
  if (best) return { doctorId: (best as { id: string }).id };
  return written ? { doctorName: written } : {};
}

// --------------------------------------------------------------- Department

const DEPARTMENT_ALIASES: [string, RegExp][] = [
  [
    'General Medicine',
    /\b(?:general\s+medicine|gen\.?\s*med(?:icine)?|medicine\s+opd|dept\.?\s+of\s+medicine)\b/i,
  ],
  ['Orthopaedics', /\b(?:ortho\w*|orthopaed\w*|orthoped\w*)\b/i],
  ['ENT', /\bENT\b|\bE\.N\.T\b/],
  ['Gynaecology', /\b(?:gynae\w*|gynec\w*|obstetric\w*|obg|o\s*&\s*g)\b/i],
  ['Paediatrics', /\b(?:paediatric\w*|pediatric\w*|child\s+health)\b/i],
  ['Dermatology', /\b(?:dermatolog\w*|derma\b|skin)\b/i],
  ['Cardiology', /\b(?:cardiolog\w*|cardio\b)/i],
  ['Dental', /\b(?:dental|dentistry|dentist)\b/i],
  ['Ophthalmology', /\b(?:ophthalmolog\w*|ophthal\w*|eye)\b/i],
  ['Neurology', /\b(?:neurolog\w*|neuro\b)/i],
  ['Pulmonology', /\b(?:pulmonolog\w*|pulmonary|chest\s+medicine)\b/i],
  ['Psychiatry', /\b(?:psychiatr\w*|psych\b)/i],
  ['Surgery', /\b(?:surgery|surgical)\b/i],
];

const DEPT_LABEL_LINE = /\b(?:dept|department|speciality|specialty|clinic|opd|consultation)\b/i;

function findDepartment(lines: string[]): string | undefined {
  const match = (line: string) => DEPARTMENT_ALIASES.find(([, re]) => re.test(line))?.[0];
  for (const line of lines.filter((l) => DEPT_LABEL_LINE.test(l))) {
    const m = match(line);
    if (m) return m;
  }
  for (const line of lines) {
    const m = match(line);
    if (m) return m;
  }
  return undefined;
}

// ----------------------------------------------------------- Clinical text

type ClinicalKey = 'reason' | 'diagnosis' | 'notes';
const CLINICAL_LABELS: [ClinicalKey, RegExp][] = [
  [
    'reason',
    /^\s*(?:c\s*\/\s*o|presenting\s+complaints?|chief\s+complaints?|complaints?|symptoms?|reason(?:\s+for\s+visit)?|history)\s*[:\-]/i,
  ],
  [
    'diagnosis',
    /^\s*(?:provisional\s+diagnosis|final\s+diagnosis|diagnosis|impression|d\s*x)\s*[:\-]/i,
  ],
  [
    'notes',
    /^\s*(?:advice|advise|rx|treatment|plan|remarks?|notes?|medication|prescription)\s*[:\-]/i,
  ],
];
const ANY_LABEL = /^\s*[A-Za-z/ ]{2,24}\s*[:\-]\s*\S/;

/** Mostly letters and sensible length: filters OCR noise from handwriting. */
function readableText(s: string): boolean {
  const letters = (s.match(/[A-Za-z]/g) ?? []).length;
  const words = s.split(/\s+/).filter((w) => /[A-Za-z]{2,}/.test(w));
  return letters >= 4 && letters / s.replace(/\s/g, '').length >= 0.6 && words.length >= 1;
}

function findClinical(lines: string[]): Partial<Record<ClinicalKey, string>> {
  const out: Partial<Record<ClinicalKey, string>> = {};
  lines.forEach((line, i) => {
    for (const [key, re] of CLINICAL_LABELS) {
      const m = re.exec(line);
      if (!m || out[key]) continue;
      const first = line.slice(m[0].length).trim();
      if (!readableText(first)) continue; // handwriting noise: leave the field empty
      const parts = [first];
      // Continuation lines: until the next "Label:" line, at most 3, each readable on its own.
      for (let j = i + 1; j < lines.length && parts.length < 4; j++) {
        if (ANY_LABEL.test(lines[j]) || DATE_LABEL_LINE.test(lines[j]) || !readableText(lines[j]))
          break;
        parts.push(lines[j]);
      }
      const text = parts.join(' ').replace(/\s+/g, ' ').trim();
      if (readableText(text)) out[key] = text.slice(0, 500);
    }
  });
  return out;
}

// ---------------------------------------------------------------------- Fee

const FEE_RE =
  /(?:\bRs\.?|₹|\bINR\b|\bAmount\b|\bFees?\b)\s*[:\-=]?\s*(?:Rs\.?|₹|INR)?\s*(\d[\d,]*(?:\.\d{1,2})?)/gi;

function findFee(text: string): number | undefined {
  for (const m of text.matchAll(FEE_RE)) {
    const paise = parseRupeesToPaise(m[1]);
    if (paise !== null && paise > 0 && paise <= 10_000_000) return paise;
  }
  return undefined;
}

// --------------------------------------------------------------------- Main

/**
 * Pure heuristics (no AI) that pull the fields we care about out of OCR text from an
 * OP ticket. Every field is optional; callers must only fill form fields that are empty.
 */
export function extractOpTicketFields(
  text: string,
  knownHospitals: KnownHospital[],
  knownDoctors: KnownDoctor[] = [],
): ExtractedFields {
  const cleaned = text.replace(/\r/g, '');
  const lines = cleaned
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const out: ExtractedFields = {};
  const opNumber = findOpNumber(cleaned);
  if (opNumber) out.opNumber = opNumber;
  const date = findDate(lines);
  if (date) out.date = date;
  Object.assign(out, findHospital(lines, knownHospitals));
  Object.assign(out, findDoctor(lines, knownDoctors, out.hospitalId));
  const department = findDepartment(lines);
  if (department) out.department = department;
  Object.assign(out, findClinical(lines));
  const fee = findFee(cleaned);
  if (fee) out.feePaise = fee;
  const medicines = findMedicinesInText(cleaned);
  if (medicines.length > 0) out.medicines = medicines;
  return out;
}
