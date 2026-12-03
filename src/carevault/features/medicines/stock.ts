/** Numeric size of one dose: "1" → 1, "½" → 0.5, "5 ml" → 5, "1½" → 1.5; null when unknown. */
export function doseUnits(doseAmount: string | null): number | null {
  if (!doseAmount) return null;
  const t = doseAmount.trim();
  const f = /^(\d)\s*\/\s*(\d)\b/.exec(t);
  if (f) return Number(f[1]) / Number(f[2]);
  const m = /^(\d+(?:\.\d+)?)?\s*(½|¼|¾)?/.exec(t);
  if (m && (m[1] || m[2])) {
    const frac = m[2] === '½' ? 0.5 : m[2] === '¼' ? 0.25 : m[2] === '¾' ? 0.75 : 0;
    return (m[1] ? Number(m[1]) : 0) + frac;
  }
  return null;
}

/** Stock after one Taken dose. Unknown dose size counts as 1 unit; never below 0; null stays null. */
export function decrementStock(stock: number | null, doseAmount: string | null): number | null {
  if (stock === null) return null;
  const used = doseUnits(doseAmount) ?? 1;
  return Math.max(0, Math.round((stock - used) * 100) / 100);
}

/** Units used per day by the schedule (times per day × dose size). */
export function unitsPerDay(timesPerDay: number, doseAmount: string | null): number {
  return timesPerDay * (doseUnits(doseAmount) ?? 1);
}

/** Whole days the remaining stock lasts; null when stock isn't tracked or the medicine is SOS. */
export function daysOfStockLeft(stock: number | null, perDay: number): number | null {
  if (stock === null || perDay <= 0) return null;
  return Math.floor(stock / perDay);
}

/** True when the stock covers `alertDays` days or fewer (and the medicine is still running). */
export function refillDue(
  stock: number | null,
  perDay: number,
  alertDays: number,
  daysRemainingInCourse: number | null,
): boolean {
  const left = daysOfStockLeft(stock, perDay);
  if (left === null) return false;
  // Not needed when the course ends before the stock does.
  if (daysRemainingInCourse !== null && left >= daysRemainingInCourse) return false;
  return left <= alertDays;
}
