import {
  addMonths,
  addWeeks,
  differenceInCalendarDays,
  format,
  isValid,
  parseISO,
  startOfDay,
} from 'date-fns';

/** App-wide display format, e.g. "17 Nov 2026". */
export const DISPLAY_DATE_FORMAT = 'dd MMM yyyy';

/** Dates are stored as local calendar days ("yyyy-MM-dd"), never as instants. */
export const toIsoDate = (d: Date): string => format(d, 'yyyy-MM-dd');

export const todayIso = (now: Date = new Date()): string => toIsoDate(now);

/** Parses "yyyy-MM-dd" as a local date (no timezone shift). Returns null if invalid. */
export function fromIsoDate(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const d = parseISO(iso);
  return isValid(d) ? d : null;
}

/** "2026-11-17" -> "17 Nov 2026"; empty/invalid -> "". */
export function formatDisplayDate(iso: string | null | undefined): string {
  const d = fromIsoDate(iso);
  return d ? format(d, DISPLAY_DATE_FORMAT) : '';
}

/** "2026-11-17" -> "November 2026" (timeline group header). */
export function formatMonthHeading(iso: string): string {
  const d = fromIsoDate(iso);
  return d ? format(d, 'MMMM yyyy') : '';
}

/** Whole calendar days from `from` to the target date (negative if in the past). */
export function daysUntil(iso: string, from: Date = new Date()): number | null {
  const d = fromIsoDate(iso);
  return d ? differenceInCalendarDays(d, startOfDay(from)) : null;
}

export function daysLeftLabel(days: number): string {
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days === -1) return 'Yesterday';
  return days > 0 ? `In ${days} days` : `${-days} days ago`;
}

export const FOLLOW_UP_PRESETS = {
  '1w': { label: '1 week', add: (d: Date) => addWeeks(d, 1) },
  '2w': { label: '2 weeks', add: (d: Date) => addWeeks(d, 2) },
  '1m': { label: '1 month', add: (d: Date) => addMonths(d, 1) },
  '3m': { label: '3 months', add: (d: Date) => addMonths(d, 3) },
} as const;

export type FollowUpPreset = keyof typeof FOLLOW_UP_PRESETS;

/** ISO follow-up date for a quick-chip preset, counted from `from` (default today). */
export function followUpFromPreset(preset: FollowUpPreset, from: Date = new Date()): string {
  return toIsoDate(FOLLOW_UP_PRESETS[preset].add(from));
}

/** Inclusive-start / exclusive-end ISO bounds of the month containing `ref`, shifted by `offset`. */
export function monthBounds(ref: Date, offset = 0): { start: string; end: string } {
  const first = new Date(ref.getFullYear(), ref.getMonth() + offset, 1);
  const next = new Date(ref.getFullYear(), ref.getMonth() + offset + 1, 1);
  return { start: toIsoDate(first), end: toIsoDate(next) };
}
