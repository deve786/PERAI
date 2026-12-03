/** Pre-visit prep: pure helpers (tested). */

export interface PrepQuestion {
  text: string;
  asked: boolean;
  answerNote: string;
}
export interface ChecklistItem {
  text: string;
  done: boolean;
}

export interface SinceInput {
  sinceDay: string;
  medicines: { name: string; startDate: string | null; status: string; updatedAt: string }[];
  adherence: number | null;
  labs: { name: string; value: string; flag: string; testedOn: string }[];
  vitals: { label: string; average: string; count: number }[];
  symptoms: { symptom: string; severity: number; loggedAt: string }[];
}

export interface SinceSummary {
  started: string[];
  stopped: string[];
  adherence: number | null;
  newLabs: { name: string; value: string; flag: string; testedOn: string }[];
  vitals: { label: string; average: string; count: number }[];
  symptoms: { symptom: string; severity: number }[];
  /** Short plain lines for the screen and the doctor summary. */
  lines: string[];
}

/** Everything that changed since the last visit, computed locally (no AI). */
export function sinceLastVisit(i: SinceInput): SinceSummary {
  const started = i.medicines
    .filter((m) => m.startDate && m.startDate >= i.sinceDay)
    .map((m) => m.name);
  const stopped = i.medicines
    .filter(
      (m) =>
        (m.status === 'stopped' || m.status === 'completed') &&
        m.updatedAt.slice(0, 10) >= i.sinceDay,
    )
    .map((m) => m.name);
  const newLabs = i.labs.filter((l) => l.testedOn >= i.sinceDay);
  const symptoms = i.symptoms
    .filter((s) => s.loggedAt.slice(0, 10) >= i.sinceDay)
    .map((s) => ({ symptom: s.symptom, severity: s.severity }));
  const lines: string[] = [];
  if (started.length) lines.push(`Started: ${started.join(', ')}`);
  if (stopped.length) lines.push(`Stopped or finished: ${stopped.join(', ')}`);
  if (i.adherence !== null) lines.push(`Doses taken: ${i.adherence}%`);
  const flagged = newLabs.filter(
    (l) => l.flag === 'high' || l.flag === 'low' || l.flag === 'abnormal',
  );
  if (newLabs.length) {
    lines.push(
      `New lab results: ${newLabs.length}${flagged.length ? ` (${flagged.length} outside the report range: ${flagged.map((l) => l.name).join(', ')})` : ''}`,
    );
  }
  for (const v of i.vitals)
    if (v.count)
      lines.push(
        `${v.label}: average ${v.average} (${v.count} reading${v.count === 1 ? '' : 's'})`,
      );
  if (symptoms.length)
    lines.push(
      `Symptoms logged: ${symptoms.map((s) => `${s.symptom} (${s.severity}/5)`).join(', ')}`,
    );
  if (!lines.length) lines.push('Nothing new recorded since the last visit.');
  return { started, stopped, adherence: i.adherence, newLabs, vitals: i.vitals, symptoms, lines };
}

const FASTING_RE = /\b(?:fasting|FBS|lipid(?:\s+profile)?|cholesterol|triglycerides?)\b/i;

/** Default checklist for a follow-up. */
export function defaultChecklist(ctx: {
  opNumber: string | null;
  hasPrescription: boolean;
  activeMedicines: number;
  /** Text from the last visit (notes, advice, OCR) used to spot a fasting test. */
  lastVisitText: string;
}): ChecklistItem[] {
  const items = [
    ctx.opNumber ? `Carry OP ticket (OP no. ${ctx.opNumber})` : 'Carry OP ticket / OP number',
  ];
  if (ctx.hasPrescription) items.push('Carry the previous prescription');
  if (FASTING_RE.test(ctx.lastVisitText))
    items.push(
      'Fasting test may be due: check if you need to fast (usually from 10 PM the night before)',
    );
  if (ctx.activeMedicines) items.push('Carry your medicines list (or show the doctor summary)');
  items.push('Carry recent lab reports');
  return items.map((text) => ({ text, done: false }));
}

/** Day the reminder should fire: 2 days before, at 9:00 local time. */
export function prepReminderAt(followUpDay: string): Date {
  const [y, m, d] = followUpDay.split('-').map(Number);
  return new Date(y, m - 1, d - 2, 9, 0, 0, 0);
}

export function parseJsonArray<T>(json: string | null | undefined): T[] {
  try {
    const v = JSON.parse(json ?? '[]') as unknown;
    return Array.isArray(v) ? (v as T[]) : [];
  } catch {
    return [];
  }
}
