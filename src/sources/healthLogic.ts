/**
 * Health records (CareVault) as an Ask source — the ranking and the wording.
 *
 * Pure: no database, no React Native, so it runs under plain Node and is
 * covered by test-logic.ts. The reading of the records lives in health.ts.
 */
import { tokenize } from '@/ai/retrieval';

export type HealthKind = 'visit' | 'medicine' | 'lab' | 'vital' | 'symptom';

export interface HealthRecord {
  /** Row id in the CareVault database. */
  id: string;
  kind: HealthKind;
  /** The visit this belongs to, when it belongs to one — opens that visit. */
  visitId: string | null;
  /** Short label for the evidence card. */
  title: string;
  /** ISO date (or datetime) the record is about, for ordering and display. */
  date: string | null;
  /** Everything worth reading about the record, as plain text. */
  text: string;
}

/** What the question is about, so a question with no matching words still finds the right kind of record. */
const KIND_WORDS: Record<HealthKind, RegExp> = {
  visit: /\b(visit|visits|doctor|doctors|dr|hospital|hospitals|clinic|appointment|appointments|consult\w*|follow ?-?up|checkup|check-up|prescription|op|diagnos\w*|treatment)\b/i,
  medicine: /\b(medicine|medicines|medication|medications|tablet|tablets|pill|pills|dose|doses|capsule|syrup|refill|stock|prescribed|taking|drug|drugs)\b/i,
  lab: /\b(lab|labs|test|tests|report|reports|blood|hba1c|sugar|cholesterol|thyroid|haemoglobin|hemoglobin|creatinine|result|results)\b/i,
  vital: /\b(vital|vitals|bp|pressure|pulse|weight|temperature|spo2|oxygen|glucose|height|heart ?rate)\b/i,
  symptom: /\b(symptom|symptoms|pain|fever|cough|headache|nausea|dizzy|dizziness|feeling|ache)\b/i,
};

/** Words that appear in nearly every health question and so say nothing about which record is meant. */
const HEALTH_NOISE = new Set([
  'health', 'record', 'records', 'medical', 'show', 'tell', 'give', 'find', 'list', 'last', 'recent',
  'latest', 'did', 'have', 'been', 'much', 'many', 'data', 'details', 'detail', 'info', 'information',
]);

/** The words worth matching on. */
export function healthTerms(question: string): string[] {
  return [...new Set(tokenize(question).filter((w) => !HEALTH_NOISE.has(w)))];
}

/** Which kinds of record the question is evidently about. */
export function kindsAsked(question: string): Set<HealthKind> {
  const kinds = new Set<HealthKind>();
  for (const kind of Object.keys(KIND_WORDS) as HealthKind[]) {
    if (KIND_WORDS[kind].test(question)) kinds.add(kind);
  }
  return kinds;
}

/** How many distinct search terms the text contains. */
export function termScore(text: string, terms: string[]): number {
  if (terms.length === 0) return 0;
  const lower = text.toLowerCase();
  let hits = 0;
  for (const term of terms) if (lower.includes(term)) hits += 1;
  return hits;
}

/**
 * The records worth putting in front of the model.
 *
 * Each record is scored by how many distinct search terms it contains and the
 * ones well below the best match are dropped, as with documents — an unranked
 * match on "the" would send the whole record. A question that names a kind of
 * record without matching any words in it ("what medicines am I on") gets the
 * newest of that kind, since the words of the question are not in the records.
 */
export function pickHealthRecords(
  question: string,
  records: HealthRecord[],
  limit = 14,
  perKindFallback = 8,
): HealthRecord[] {
  const terms = healthTerms(question);
  const kinds = kindsAsked(question);

  const scored = records
    .map((record) => ({ record, hits: termScore(record.text, terms) }))
    .filter((entry) => entry.hits > 0);

  let chosen: HealthRecord[] = [];
  if (scored.length > 0) {
    const best = Math.max(...scored.map((entry) => entry.hits));
    const threshold = Math.max(1, Math.ceil(best / 2));
    chosen = scored
      .filter((entry) => entry.hits >= threshold)
      .sort((a, b) => b.hits - a.hits || (b.record.date ?? '').localeCompare(a.record.date ?? ''))
      .map((entry) => entry.record);
  }

  // A named kind with nothing matched by words: give the newest of that kind.
  if (chosen.length < limit && kinds.size > 0) {
    const have = new Set(chosen.map((record) => record.id));
    for (const kind of kinds) {
      const newest = records
        .filter((record) => record.kind === kind && !have.has(record.id))
        .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))
        .slice(0, perKindFallback);
      // Only when the question had nothing better: a worded match already says what was meant.
      if (scored.length === 0) chosen = chosen.concat(newest);
    }
  }

  return chosen.slice(0, limit);
}

/** One record as the model reads it. The reference id is what it cites. */
export function renderHealthRecord(record: HealthRecord, refId: string): string {
  return `[${refId}] ${record.text}`;
}

/** The label and card line for the Ask screen's evidence. */
export function healthBadge(kind: HealthKind): string {
  switch (kind) {
    case 'visit':
      return '🩺 Visit';
    case 'medicine':
      return '💊 Medicine';
    case 'lab':
      return '🧪 Lab result';
    case 'vital':
      return '❤️ Vital';
    case 'symptom':
      return '📝 Symptom';
  }
}

/** Joins the parts that exist: "A · B · C". */
export function joinParts(parts: Array<string | null | undefined | false>): string {
  return parts.filter((part): part is string => typeof part === 'string' && part.trim().length > 0).join(' · ');
}
