import type { VitalContext, VitalType } from '@cv/db/schema';

export interface VitalMeta {
  label: string;
  /** Canonical unit stored in the database. */
  unit: string;
  /** Allowed range for value 1 (and value 2 for BP) in canonical units. */
  range: [number, number];
  range2?: [number, number];
  /** Typical range; outside it the app asks "Are you sure?". */
  typical: [number, number];
  typical2?: [number, number];
  decimals: number;
  contexts?: VitalContext[];
}

export const VITAL_META: Record<VitalType, VitalMeta> = {
  bp: {
    label: 'Blood pressure',
    unit: 'mmHg',
    range: [50, 260],
    range2: [30, 160],
    typical: [90, 140],
    typical2: [60, 90],
    decimals: 0,
    contexts: ['resting', 'after_activity'],
  },
  sugar: {
    label: 'Blood sugar',
    unit: 'mg/dL',
    range: [20, 600],
    typical: [70, 180],
    decimals: 0,
    contexts: ['fasting', 'post_meal', 'random', 'bedtime'],
  },
  weight: { label: 'Weight', unit: 'kg', range: [1, 300], typical: [30, 150], decimals: 1 },
  spo2: { label: 'Oxygen (SpO₂)', unit: '%', range: [50, 100], typical: [94, 100], decimals: 0 },
  temperature: {
    label: 'Temperature',
    unit: '°F',
    range: [90, 110],
    typical: [96, 100],
    decimals: 1,
  },
  pulse: { label: 'Pulse', unit: 'bpm', range: [20, 250], typical: [50, 110], decimals: 0 },
  height: { label: 'Height', unit: 'cm', range: [30, 250], typical: [100, 210], decimals: 0 },
};

export const CONTEXT_LABEL: Record<VitalContext, string> = {
  fasting: 'Fasting',
  post_meal: 'After food',
  random: 'Random',
  bedtime: 'Bedtime',
  resting: 'Resting',
  after_activity: 'After activity',
};

// ------------------------------------------------------------------ units
export type WeightUnit = 'kg' | 'lb';
export type TempUnit = 'F' | 'C';
export type SugarUnit = 'mg/dL' | 'mmol/L';
export interface UnitPrefs {
  weight: WeightUnit;
  temperature: TempUnit;
  sugar: SugarUnit;
}
export const DEFAULT_UNITS: UnitPrefs = { weight: 'kg', temperature: 'F', sugar: 'mg/dL' };

const round = (n: number, d: number): number => Math.round(n * 10 ** d) / 10 ** d;

/** Canonical → the user's preferred display unit. */
export function toDisplay(
  type: VitalType,
  v: number,
  u: UnitPrefs,
): { value: number; unit: string } {
  if (type === 'weight' && u.weight === 'lb') return { value: round(v * 2.20462, 1), unit: 'lb' };
  if (type === 'temperature' && u.temperature === 'C')
    return { value: round(((v - 32) * 5) / 9, 1), unit: '°C' };
  if (type === 'sugar' && u.sugar === 'mmol/L')
    return { value: round(v / 18.016, 1), unit: 'mmol/L' };
  return { value: round(v, VITAL_META[type].decimals), unit: VITAL_META[type].unit };
}

/** Display unit → canonical, for saving what the user typed. */
export function toCanonical(type: VitalType, v: number, u: UnitPrefs): number {
  if (type === 'weight' && u.weight === 'lb') return round(v / 2.20462, 2);
  if (type === 'temperature' && u.temperature === 'C') return round((v * 9) / 5 + 32, 2);
  if (type === 'sugar' && u.sugar === 'mmol/L') return round(v * 18.016, 1);
  return v;
}

// ------------------------------------------------------------- validation
export interface VitalCheck {
  /** Blocking: impossible values. */
  error: string | null;
  /** Unusual but possible: ask "Are you sure?". */
  unusual: boolean;
  /** Far outside the usual range: show the calm notice (never a diagnosis). */
  notice: string | null;
}

export const OUTSIDE_NOTICE =
  'This reading is outside the usual range. If you feel unwell, contact your doctor or call 108.';

/** Values are canonical. */
export function checkVital(type: VitalType, v1: number | null, v2: number | null): VitalCheck {
  const m = VITAL_META[type];
  if (v1 === null || !Number.isFinite(v1))
    return { error: 'Enter a value.', unusual: false, notice: null };
  if (v1 < m.range[0] || v1 > m.range[1]) {
    return {
      error: `${m.label} must be between ${m.range[0]} and ${m.range[1]} ${m.unit}.`,
      unusual: false,
      notice: null,
    };
  }
  if (type === 'bp') {
    if (v2 === null || !Number.isFinite(v2))
      return { error: 'Enter both numbers (top and bottom).', unusual: false, notice: null };
    const r2 = m.range2 as [number, number];
    if (v2 < r2[0] || v2 > r2[1])
      return {
        error: `The lower number must be between ${r2[0]} and ${r2[1]}.`,
        unusual: false,
        notice: null,
      };
    if (v2 >= v1)
      return {
        error: 'The top number should be higher than the bottom number.',
        unusual: false,
        notice: null,
      };
  }
  const t = m.typical;
  const t2 = m.typical2;
  const unusual =
    v1 < t[0] || v1 > t[1] || (type === 'bp' && v2 !== null && !!t2 && (v2 < t2[0] || v2 > t2[1]));
  let far = false;
  if (type === 'sugar') far = v1 < 54 || v1 > 400;
  if (type === 'spo2') far = v1 < 90;
  if (type === 'bp') far = v1 >= 180 || (v2 ?? 0) >= 120;
  if (type === 'temperature') far = v1 >= 104 || v1 < 95;
  if (type === 'pulse') far = v1 < 40 || v1 > 130;
  return { error: null, unusual, notice: far ? OUTSIDE_NOTICE : null };
}

// -------------------------------------------------------------- aggregates
export interface Reading {
  measuredAt: string;
  value1: number;
  value2: number | null;
}

export interface VitalStats {
  count: number;
  avg1: number | null;
  avg2: number | null;
  min1: number | null;
  max1: number | null;
}

export function statsOf(rows: Reading[]): VitalStats {
  if (rows.length === 0) return { count: 0, avg1: null, avg2: null, min1: null, max1: null };
  const v1 = rows.map((r) => r.value1);
  const v2 = rows.map((r) => r.value2).filter((x): x is number => x !== null);
  const avg = (a: number[]) => round(a.reduce((s, x) => s + x, 0) / a.length, 1);
  return {
    count: rows.length,
    avg1: avg(v1),
    avg2: v2.length ? avg(v2) : null,
    min1: Math.min(...v1),
    max1: Math.max(...v1),
  };
}

const localDay = (iso: string): string => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Monday-based week key (local time). */
const weekKey = (iso: string): string => {
  const d = new Date(iso);
  const day = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - day);
  return localDay(d.toISOString());
};

export function aggregate(
  rows: Reading[],
  mode: 'none' | 'daily_avg' | 'weekly_avg',
): { key: string; value1: number; value2: number | null; count: number }[] {
  if (mode === 'none')
    return rows.map((r) => ({ key: r.measuredAt, value1: r.value1, value2: r.value2, count: 1 }));
  const keyOf = mode === 'daily_avg' ? localDay : weekKey;
  const groups = new Map<string, Reading[]>();
  for (const r of rows)
    groups.set(keyOf(r.measuredAt), [...(groups.get(keyOf(r.measuredAt)) ?? []), r]);
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, list]) => {
      const s = statsOf(list);
      return { key, value1: s.avg1 as number, value2: s.avg2, count: s.count };
    });
}

/** "120/80 mmHg", "98 mg/dL", "72.5 kg". */
export function formatVital(type: VitalType, v1: number, v2: number | null, u: UnitPrefs): string {
  const a = toDisplay(type, v1, u);
  if (type === 'bp' && v2 !== null) return `${Math.round(v1)}/${Math.round(v2)} ${a.unit}`;
  return `${a.value} ${a.unit}`;
}
