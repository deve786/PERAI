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

// ---------------------------------------------------------------- bills that repeat every N months

/** Whole months from one "YYYY-MM" to another (negative when `to` is earlier). */
export function monthsBetween(fromYm: string, toYm: string): number {
  const [fy, fm] = fromYm.split('-').map(Number);
  const [ty, tm] = toYm.split('-').map(Number);
  return (ty - fy) * 12 + (tm - fm);
}

/**
 * Is a bill that repeats every `every` months due in this month? It is due in its first
 * month (the anchor) and every `every` months after, never before. Monthly (1) is due in
 * every month from the anchor on.
 */
export function isDueMonth(ym: string, anchorYm: string, every: number): boolean {
  const gap = Math.max(1, Math.round(every));
  const d = monthsBetween(anchorYm, ym);
  return d >= 0 && d % gap === 0;
}

/**
 * The next date a repeating bill falls on, today included. With no plan (older bills) it is
 * monthly: this month's day if it has not passed, else next month's.
 */
/** A bill is shown on the Expense tab (and in the briefing) only when it is due within this many days. */
export const SHOW_BILLS_WITHIN_DAYS = 5;

export function nextBillDate(o: { day: number; today: string; every?: number | null; anchorYm?: string | null }): string {
  const every = Math.max(1, Math.round(o.every ?? 1));
  const todayYm = o.today.slice(0, 7);
  const todayDay = Number(o.today.slice(8, 10));
  let ym = o.anchorYm && o.anchorYm > todayYm ? o.anchorYm : todayYm;
  for (let i = 0; i < 400; i++) {
    const due = o.anchorYm ? isDueMonth(ym, o.anchorYm, every) : true;
    if (due && (ym > todayYm || dayInMonth(o.day, ym) >= todayDay)) return dateInMonth(o.day, ym);
    ym = monthAfter(ym);
  }
  return dateInMonth(o.day, ym);
}

/** "Every month", "Every 3 months", "Every year", "Every 18 months". */
export function everyLabel(every: number | null | undefined): string {
  const n = Math.max(1, Math.round(every ?? 1));
  if (n === 1) return 'Every month';
  if (n === 12) return 'Every year';
  if (n % 12 === 0) return `Every ${n / 12} years`;
  return `Every ${n} months`;
}

/** What a bill costs per month on average, for monthly totals: a ₹12,000 yearly premium is ₹1,000. */
export function monthlyEquivalent(amount: number, every: number | null | undefined): number {
  const n = Math.max(1, Math.round(every ?? 1));
  return Math.round((amount / n) * 100) / 100;
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2027-01" → "Jan 2027". */
export function ymLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  return `${MONTH_NAMES[m - 1] ?? ym} ${y}`;
}

/** The next `count` months from today's, as "YYYY-MM", for choosing a first or next payment month. */
export function monthChoices(today: string, count = 13): string[] {
  const out: string[] = [];
  let ym = today.slice(0, 7);
  for (let i = 0; i < count; i++) {
    out.push(ym);
    ym = monthAfter(ym);
  }
  return out;
}
