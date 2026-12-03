import { addDays, format, parseISO } from 'date-fns';

export interface FollowUpSuggestion {
  afterDays: number | null;
  /** ISO yyyy-MM-dd */
  date: string;
  /** The phrase as written, e.g. "review after 2 weeks". */
  text: string;
}

const UNIT_DAYS = (u: string): number => (u.startsWith('w') ? 7 : u.startsWith('m') ? 30 : 1);
const iso = (d: Date): string => format(d, 'yyyy-MM-dd');

const TRIGGER = String.raw`(?:review|follow\s*-?\s*up|f\s*\/\s*u|revisit|re-?visit|rv|come|visit|consult|see|show)`;
const RELATIVE = new RegExp(
  String.raw`\b${TRIGGER}\b[^.\n\d]{0,25}?\b(?:after|in|within)\s+(\d{1,2})\s*(days?|d|weeks?|wks?|w|months?|mos?|m)\b`,
  'i',
);
const RELATIVE_AFTER_FIRST = new RegExp(
  String.raw`\b(?:after|in)\s+(\d{1,2})\s*(days?|weeks?|wks?|months?|mos?)\b[^.\n]{0,15}\b(?:for\s+)?${TRIGGER}\b`,
  'i',
);
const WEEKS_FRACTION = new RegExp(
  String.raw`\b${TRIGGER}\b[^.\n\d]{0,25}?(\d{1,2})\s*\/\s*(52|12)\b`,
  'i',
);
const BARE_FRACTION = /(?<![\d/])(\d{1,2})\s*\/\s*(52|12)\b(?!\s*\/\d)/;
const ABSOLUTE = new RegExp(
  String.raw`\b${TRIGGER}\b[^.\n\d]{0,20}?(?:on\s+)?(\d{1,2})\s*[/.\-]\s*(\d{1,2})\s*[/.\-]\s*(\d{4}|\d{2})\b`,
  'i',
);

/**
 * Regex fallback (AI off): finds "review after 2 weeks", "after 1 month for review", "1/52",
 * "review on 25/12/2026" in OCR text. Relative times are counted from `baseIso` (the visit date
 * or today).
 */
export function detectFollowUp(text: string, baseIso: string): FollowUpSuggestion | null {
  const base = parseISO(baseIso);

  let m = ABSOLUTE.exec(text);
  if (m) {
    const y = Number(m[3]) < 100 ? 2000 + Number(m[3]) : Number(m[3]);
    const d = new Date(y, Number(m[2]) - 1, Number(m[1]));
    if (d.getFullYear() === y && d.getMonth() === Number(m[2]) - 1 && iso(d) >= baseIso) {
      return { afterDays: null, date: iso(d), text: m[0].trim() };
    }
  }

  m = RELATIVE.exec(text) ?? RELATIVE_AFTER_FIRST.exec(text);
  if (m) {
    const days = Number(m[1]) * UNIT_DAYS(m[2].toLowerCase());
    if (days > 0 && days <= 366)
      return { afterDays: days, date: iso(addDays(base, days)), text: m[0].trim() };
  }

  m =
    WEEKS_FRACTION.exec(text) ??
    (/\b(?:review|f\/u|follow)/i.test(text) ? BARE_FRACTION.exec(text) : null);
  if (m) {
    const n = Number(m[1]);
    const days = m[2] === '52' ? n * 7 : n * 30;
    if (days > 0 && days <= 366)
      return { afterDays: days, date: iso(addDays(base, days)), text: m[0].trim() };
  }
  return null;
}

/** From a parsed prescription: explicit date, else `after_days`, else the written phrase. */
export function followUpFromParsed(
  fu: { after_days: number | null; date: string | null; text_as_written: string | null } | null,
  baseIso: string,
): FollowUpSuggestion | null {
  if (!fu) return null;
  const text = fu.text_as_written ?? '';
  if (fu.date && fu.date >= baseIso) return { afterDays: fu.after_days, date: fu.date, text };
  if (fu.after_days && fu.after_days > 0) {
    return { afterDays: fu.after_days, date: iso(addDays(parseISO(baseIso), fu.after_days)), text };
  }
  return text ? detectFollowUp(text, baseIso) : null;
}
