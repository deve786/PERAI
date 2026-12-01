/**
 * Entries the app adds by itself on a day of every month: a salary coming in,
 * or an SIP going out. The pure rules — which months are due, what an SIP does
 * to a fund — live here so they can be tested; the database part is in
 * autoEntriesDb.ts.
 */

export type AutoKind = 'income' | 'sip';

const round2 = (n: number) => Math.round(n * 100) / 100;

const pad = (n: number) => String(n).padStart(2, '0');

/** "2026-12" → the month after, "2027-01". */
export function monthAfter(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${pad(m + 1)}`;
}

export function monthBefore(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${pad(m - 1)}`;
}

/** The day an entry set for `day` really falls on in a month: the 31st becomes the last day of a shorter month. */
export function dayInMonth(day: number, ym: string): number {
  const [y, m] = ym.split('-').map(Number);
  const last = new Date(y, m, 0).getDate();
  return Math.min(Math.max(1, Math.round(day)), last);
}

export function dateInMonth(day: number, ym: string): string {
  return `${ym}-${pad(dayInMonth(day, ym))}`;
}

/**
 * The first month an entry should post in. A new entry never posts for a day
 * already gone — you may well have recorded this month's salary yourself — so
 * it starts this month if its day is today or still ahead, else next month.
 */
export function firstMonth(day: number, today: string): string {
  const ym = today.slice(0, 7);
  return dayInMonth(day, ym) >= Number(today.slice(8, 10)) ? ym : monthAfter(ym);
}

/** Months still to post, oldest first: from the start month (or the month after the last one posted) up to today. */
export function dueMonths(o: {
  startYm: string;
  lastYm: string | null;
  day: number;
  today: string;
  /** Most months caught up at once, if the app was not opened for a long time. */
  limit?: number;
}): { ym: string; date: string }[] {
  const todayYm = o.today.slice(0, 7);
  const todayDay = Number(o.today.slice(8, 10));
  const limit = o.limit ?? 12;
  const out: { ym: string; date: string }[] = [];
  let ym = o.lastYm && monthAfter(o.lastYm) > o.startYm ? monthAfter(o.lastYm) : o.startYm;
  while (ym <= todayYm && out.length < limit) {
    // This month counts only once its day has come.
    if (ym === todayYm && dayInMonth(o.day, ym) > todayDay) break;
    out.push({ ym, date: dateInMonth(o.day, ym) });
    ym = monthAfter(ym);
  }
  return out;
}

/** When it posts next, as a date. */
export function nextDate(o: { startYm: string; lastYm: string | null; day: number; today: string }): string {
  const due = dueMonths({ ...o, limit: 1 });
  if (due.length > 0) return due[0].date;
  // Nothing due yet: the next month to post, which is this month when its day is still ahead.
  const after = o.lastYm && monthAfter(o.lastYm) > o.startYm ? monthAfter(o.lastYm) : o.startYm;
  return dateInMonth(o.day, after);
}

/** "1st", "2nd", "3rd", "11th", "22nd". */
export function ordinal(n: number): string {
  const v = n % 100;
  if (v >= 11 && v <= 13) return `${n}th`;
  return `${n}${({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th'}`;
}

/** "On the 5th", or "On the 31st, or the last day of shorter months". */
export function dayText(day: number): string {
  return day >= 29 ? `On the ${ordinal(day)}, or the last day of shorter months` : `On the ${ordinal(day)}`;
}

/**
 * An SIP puts the money into the fund: its value and the amount invested both
 * go up by the instalment (or both down, to take one back). A fund saved
 * without an invested figure counts its whole value as invested.
 */
export function stockAfterSip(fund: { balance: number; invested: number | null | undefined }, amount: number): { balance: number; invested: number } {
  const invested = fund.invested ?? fund.balance;
  return { balance: round2(fund.balance + amount), invested: round2(invested + amount) };
}

/** What can be wrong with an entry before it is saved, or null. */
export function autoProblem(o: {
  kind: AutoKind;
  amount: number;
  day: number;
  hasBank: boolean;
  hasFund: boolean;
}): string | null {
  if (!Number.isFinite(o.amount) || o.amount <= 0) return 'Enter the amount.';
  if (!Number.isInteger(o.day) || o.day < 1 || o.day > 31) return 'Pick a day from 1 to 31.';
  if (o.kind === 'sip' && !o.hasFund) return 'Pick the fund it goes into.';
  if (o.kind === 'sip' && !o.hasBank) return 'Pick the bank it is paid from.';
  return null;
}
