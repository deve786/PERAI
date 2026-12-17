import { addDays, format, parseISO } from 'date-fns';

import type { DoseSlot, FoodTiming, MedicineForm } from '@cv/db/schema';

export interface FrequencyInfo {
  /** Indian notation, e.g. "1-0-1" (morning-afternoon-night) or "1-1-1-1" (m-a-e-n). Null if SOS/unknown. */
  pattern: string | null;
  slots: DoseSlot[];
  timesPerDay: number;
  isSos: boolean;
  /** Amount per slot, in the same order as `slots` (1 = one unit, 0.5 = half). */
  amounts: number[];
}

const SOS_RE = /\b(?:SOS|PRN|as\s+(?:needed|required)|when\s+needed|if\s+needed|if\s+required)\b/i;

const FRACTIONS: Record<string, number> = {
  '½': 0.5,
  '¼': 0.25,
  '¾': 0.75,
  '1/2': 0.5,
  '1/4': 0.25,
  '3/4': 0.75,
};

function amount(tok: string): number | null {
  const t = tok.trim();
  if (t in FRACTIONS) return FRACTIONS[t];
  if (/^\d+(?:\.\d+)?$/.test(t)) return Number(t);
  const mixed = /^(\d+)\s*(½|¼|¾)$/.exec(t);
  if (mixed) return Number(mixed[1]) + FRACTIONS[mixed[2]];
  return null;
}

const WORD_PATTERNS: [RegExp, DoseSlot[]][] = [
  [/\b(?:QID|QDS|four\s+times)\b/i, ['morning', 'afternoon', 'evening', 'night']],
  [/\b(?:TDS|TID|thrice|three\s+times)\b/i, ['morning', 'afternoon', 'night']],
  [/\b(?:BD|BID|twice)\b/i, ['morning', 'night']],
  [/\b(?:HS|at\s+bed\s*time|bed\s*time|at\s+night)\b/i, ['night']],
  [/\b(?:OD|QD|once\s+(?:a|daily)|daily)\b/i, ['morning']],
];

const ORDER: DoseSlot[] = ['morning', 'afternoon', 'evening', 'night'];
const THREE_PART: DoseSlot[] = ['morning', 'afternoon', 'night'];

/** Understands "1-0-1", "1-1-1-1", "½-0-½", "OD", "BD", "TDS", "QID", "HS", "SOS". */
export function parseFrequency(text: string): FrequencyInfo {
  const t = text.trim();
  if (SOS_RE.test(t)) return { pattern: null, slots: [], timesPerDay: 0, isSos: true, amounts: [] };

  const m =
    /((?:\d+(?:\.\d+)?|½|¼|¾|\d\/\d)(?:\s*[-–]\s*(?:\d+(?:\.\d+)?|½|¼|¾|\d\/\d)){2,3})/.exec(t);
  if (m) {
    const parts = m[1].split(/\s*[-–]\s*/).map(amount);
    if (parts.every((p) => p !== null) && (parts.length === 3 || parts.length === 4)) {
      const names = parts.length === 3 ? THREE_PART : ORDER;
      const slots: DoseSlot[] = [];
      const amounts: number[] = [];
      parts.forEach((p, i) => {
        if (p && p > 0) {
          slots.push(names[i]);
          amounts.push(p);
        }
      });
      const pattern = parts.map((p) => (p === 0.5 ? '½' : String(p))).join('-');
      return { pattern, slots, timesPerDay: slots.length, isSos: false, amounts };
    }
  }

  for (const [re, slots] of WORD_PATTERNS) {
    if (re.test(t)) {
      const names = ORDER;
      const ordered = names.filter((n) => slots.includes(n));
      const pattern =
        ordered.length === 4
          ? '1-1-1-1'
          : THREE_PART.map((n) => (ordered.includes(n) ? '1' : '0')).join('-');
      return {
        pattern,
        slots: ordered,
        timesPerDay: ordered.length,
        isSos: false,
        amounts: ordered.map(() => 1),
      };
    }
  }
  return { pattern: null, slots: [], timesPerDay: 0, isSos: false, amounts: [] };
}

/** Duration in days from "x 5 days", "x5d", "5/7", "1/52", "1/12", "for 2 weeks", "1 month". */
export function parseDuration(text: string): number | null {
  const t = text.toLowerCase();
  let m = /(\d+)\s*\/\s*52\b/.exec(t);
  if (m) return Number(m[1]) * 7;
  m = /(\d+)\s*\/\s*12\b/.exec(t);
  if (m) return Number(m[1]) * 30;
  m = /(?<![\d/])(\d{1,2})\s*\/\s*7\b/.exec(t);
  if (m) return Number(m[1]);
  m = /(?:x|×|for|\bfor)\s*(\d+)\s*(d(?:ays?|ys?)?|w(?:eeks?|ks?)?|m(?:onths?|os?)?)\b/.exec(t);
  if (!m) m = /\b(\d+)\s*(days?|dys?|weeks?|wks?|months?|mos?)\b/.exec(t);
  if (!m) m = /(?:^|\s)x\s*(\d+)\s*(d|w|m)?(?=\s|$|,)/.exec(t);
  if (m) {
    const n = Number(m[1]);
    const unit = (m[2] ?? 'd')[0];
    return unit === 'w' ? n * 7 : unit === 'm' ? n * 30 : n;
  }
  return null;
}

export function parseFoodTiming(text: string): FoodTiming {
  const t = text.toLowerCase();
  if (/\b(?:empty\s+stomach|before\s+breakfast|on\s+empty)\b/.test(t)) return 'empty_stomach';
  if (/\b(?:before\s+(?:food|meals?)|a\.?c\.?|ac)\b/.test(t)) return 'before_food';
  if (/\b(?:after\s+(?:food|meals?)|p\.?c\.?|pc)\b/.test(t)) return 'after_food';
  if (/\b(?:with\s+(?:food|meals?))\b/.test(t)) return 'with_food';
  return 'any';
}

const FORM_WORDS: [RegExp, MedicineForm][] = [
  [/^(?:tab(?:let)?s?\.?)$/i, 'tablet'],
  [/^(?:cap(?:sule)?s?\.?)$/i, 'capsule'],
  [/^(?:syp\.?|syrup|susp(?:ension)?\.?|liquid)$/i, 'syrup'],
  [/^(?:inj\.?|injection)$/i, 'injection'],
  [/^(?:drops?|gtt\.?|eye\s*drops?|ear\s*drops?|nasal\s*drops?)$/i, 'drops'],
  [/^(?:oint(?:ment)?\.?|cream|gel|lotion)$/i, 'ointment'],
  [/^(?:inh(?:aler)?\.?|rotacap|respules?)$/i, 'inhaler'],
  [/^(?:sachet|powder)$/i, 'sachet'],
];

/** "Tab" / "Cap" / "Syp" / "Inj" … → form. Unknown text → 'other'. */
export function normalizeForm(word: string | null | undefined): MedicineForm {
  const w = (word ?? '').trim();
  for (const [re, form] of FORM_WORDS) if (re.test(w)) return form;
  return 'other';
}

/** Leading "Tab."/"Cap."/"Syp."/"Inj." prefix: returns the form and the name without it. */
export function splitFormPrefix(written: string): { form: MedicineForm | null; name: string } {
  const m =
    /^\s*(tab(?:let)?|cap(?:sule)?|syp|syrup|inj(?:ection)?|oint(?:ment)?|drops?)\.?\s+(.*)$/i.exec(
      written,
    );
  if (!m) return { form: null, name: written.trim() };
  return { form: normalizeForm(m[1]), name: m[2].trim() };
}

/** First day counts as day 1: 5 days from 18 Nov ends on 22 Nov. */
export function endDateFor(startIso: string, durationDays: number): string {
  return format(addDays(parseISO(startIso), durationDays - 1), 'yyyy-MM-dd');
}

/** Number of dose reminders a medicine will produce over its whole course. */
export function totalDoses(info: Pick<FrequencyInfo, 'timesPerDay'>, durationDays: number): number {
  return info.timesPerDay * durationDays;
}
