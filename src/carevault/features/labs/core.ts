import type { LabFlag } from '@cv/db/schema';

/** low / normal / high from the range printed on the report (or the catalog default). */
export function computeFlag(
  value: number | null,
  low: number | null,
  high: number | null,
): LabFlag {
  if (value === null || (low === null && high === null)) return 'unknown';
  if (low !== null && value < low) return 'low';
  if (high !== null && value > high) return 'high';
  return 'normal';
}

/** Reads "70 - 110", "70-110", "< 200", "> 40", "up to 5.6" into numeric bounds. */
export function parseRange(text: string | null): { low: number | null; high: number | null } {
  if (!text) return { low: null, high: null };
  const t = text.replace(/,/g, '');
  let m = /(-?\d+(?:\.\d+)?)\s*(?:-|–|to)\s*(-?\d+(?:\.\d+)?)/i.exec(t);
  if (m) return { low: Number(m[1]), high: Number(m[2]) };
  m = /(?:<|<=|up\s*to|upto|less\s+than|below|max)\s*(\d+(?:\.\d+)?)/i.exec(t);
  if (m) return { low: null, high: Number(m[1]) };
  m = />=?\s*(\d+(?:\.\d+)?)|(?:above|more\s+than|min)\s*(\d+(?:\.\d+)?)/i.exec(t);
  if (m) return { low: Number(m[1] ?? m[2]), high: null };
  return { low: null, high: null };
}

/** Conversions to the unit used on charts, keyed by test code and unit (lower-case, no spaces). */
const TO_CHART: Record<string, Record<string, number>> = {
  FBS: { 'mmol/l': 18.016 },
  PPBS: { 'mmol/l': 18.016 },
  RBS: { 'mmol/l': 18.016 },
  CHOL: { 'mmol/l': 38.67 },
  HDL: { 'mmol/l': 38.67 },
  LDL: { 'mmol/l': 38.67 },
  TG: { 'mmol/l': 88.57 },
  CREAT: { 'µmol/l': 1 / 88.4, 'umol/l': 1 / 88.4 },
  UREA: { 'mmol/l': 6.006 },
  URIC: { 'µmol/l': 1 / 59.48, 'umol/l': 1 / 59.48, 'mmol/l': 16.81 },
  HB: { 'g/l': 0.1 },
  VITD: { 'nmol/l': 0.4006 },
  B12: { 'pmol/l': 1.355 },
  CA: { 'mmol/l': 4.008 },
};

const unitKey = (u: string | null): string => (u ?? '').toLowerCase().replace(/\s+/g, '');

/** Converts a value to the chart unit when we know how (mmol/L → mg/dL …); otherwise unchanged. */
export function toChartValue(code: string | null, unit: string | null, value: number): number {
  const f = code ? TO_CHART[code]?.[unitKey(unit)] : undefined;
  return f ? Math.round(value * f * 100) / 100 : value;
}

/** Same conversion for reference bounds. */
export const toChartBound = toChartValue;
