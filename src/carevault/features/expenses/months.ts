export interface MonthKey {
  /** "yyyy-MM" */
  key: string;
  /** "Nov 26" */
  label: string;
}

const NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The `count` months ending with the month of `now`, oldest first. */
export function lastMonthKeys(now: Date, count = 12): MonthKey[] {
  const out: MonthKey[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const month = d.getMonth();
    out.push({
      key: `${d.getFullYear()}-${String(month + 1).padStart(2, '0')}`,
      label: `${NAMES[month]} ${String(d.getFullYear()).slice(2)}`,
    });
  }
  return out;
}

/** Fills months that have no expenses with zero so charts always show the full range. */
export function fillMonthTotals(
  keys: MonthKey[],
  totals: ReadonlyMap<string, number>,
): (MonthKey & { total: number })[] {
  return keys.map((k) => ({ ...k, total: totals.get(k.key) ?? 0 }));
}
