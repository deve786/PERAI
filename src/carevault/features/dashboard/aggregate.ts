/** Pure aggregations for the dashboard (tested; no database access). */

export function visitsPerMonth(visitDates: string[], year: number): number[] {
  const out = Array<number>(12).fill(0);
  for (const d of visitDates) {
    if (Number(d.slice(0, 4)) === year) out[Number(d.slice(5, 7)) - 1]++;
  }
  return out;
}

/** Most frequent names (nulls ignored), ties broken alphabetically. */
export function topN(names: (string | null)[], n = 3): { name: string; count: number }[] {
  const m = new Map<string, number>();
  for (const x of names) if (x) m.set(x, (m.get(x) ?? 0) + 1);
  return [...m.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, n);
}

export interface ExpenseRow {
  paidOn: string;
  amount: number;
  category: string;
}

export function spendPerMonth(rows: ExpenseRow[], year: number): number[] {
  const out = Array<number>(12).fill(0);
  for (const r of rows)
    if (Number(r.paidOn.slice(0, 4)) === year) out[Number(r.paidOn.slice(5, 7)) - 1] += r.amount;
  return out;
}

export function spendByCategory(
  rows: ExpenseRow[],
  year: number,
): { category: string; amount: number }[] {
  const m = new Map<string, number>();
  for (const r of rows)
    if (Number(r.paidOn.slice(0, 4)) === year)
      m.set(r.category, (m.get(r.category) ?? 0) + r.amount);
  return [...m.entries()]
    .map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => b.amount - a.amount);
}

export function yearTotal(rows: ExpenseRow[], year: number): number {
  return rows
    .filter((r) => Number(r.paidOn.slice(0, 4)) === year)
    .reduce((s, r) => s + r.amount, 0);
}

/** Percent change from previous to current; null when there is no previous amount. */
export function percentChange(current: number, previous: number): number | null {
  if (!previous) return null;
  return Math.round(((current - previous) / previous) * 100);
}

/** Adherence from dose statuses (taken / (taken+skipped+missed)); pending is not counted. */
export function adherencePercent(statuses: string[]): number | null {
  const counted = statuses.filter((s) => s === 'taken' || s === 'skipped' || s === 'missed');
  if (counted.length === 0) return null;
  return Math.round((counted.filter((s) => s === 'taken').length / counted.length) * 100);
}

/** 30-day dot calendar: per day 'all' taken / 'some' / 'none' scheduled. */
export function dotCalendar(
  logs: { scheduledAt: string; status: string }[],
  days: number,
  today: Date,
): { day: string; state: 'all' | 'some' | 'none' }[] {
  const key = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const byDay = new Map<string, string[]>();
  for (const l of logs) {
    const k = key(new Date(l.scheduledAt));
    byDay.set(k, [...(byDay.get(k) ?? []), l.status]);
  }
  const out: { day: string; state: 'all' | 'some' | 'none' }[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const st = (byDay.get(key(d)) ?? []).filter((s) => s !== 'pending');
    out.push({
      day: key(d),
      state: st.length === 0 ? 'none' : st.every((s) => s === 'taken') ? 'all' : 'some',
    });
  }
  return out;
}
