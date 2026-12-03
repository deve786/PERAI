import type { LabReportResult } from '@shared/schemas';

import type { LabFlag } from '@cv/db/schema';
import { findLabTest } from '@cv/db/seeds/labTests';
import { newId } from '@cv/lib/ids';

import { computeFlag, parseRange } from './core';

/** Editable lab row (review screen and manual add). */
export interface LabDraft {
  key: string;
  testNameRaw: string;
  /** Catalog code, or null when kept as raw text */
  testCode: string | null;
  valueText: string;
  unit: string;
  refLow: number | null;
  refHigh: number | null;
  refText: string;
  flag: LabFlag;
  confidence: number | null;
}

export function emptyLabDraft(): LabDraft {
  return {
    key: newId(),
    testNameRaw: '',
    testCode: null,
    valueText: '',
    unit: '',
    refLow: null,
    refHigh: null,
    refText: '',
    flag: 'unknown',
    confidence: null,
  };
}

/** "7.2" → 7.2; "Positive" → null. */
export function numericValue(text: string): number | null {
  const t = text.trim().replace(/,/g, '');
  return /^-?\d+(?:\.\d+)?$/.test(t) ? Number(t) : null;
}

/** Recomputes the flag from the value and range (falls back to the catalog range if none printed). */
export function withFlag(d: LabDraft): LabDraft {
  const v = numericValue(d.valueText);
  const cat = d.testCode ? findLabTest(d.testNameRaw) : null;
  const low = d.refLow ?? (d.refHigh === null ? (cat?.refLow ?? null) : null);
  const high = d.refHigh ?? (d.refLow === null ? (cat?.refHigh ?? null) : null);
  return { ...d, flag: v === null ? d.flag : computeFlag(v, low, high) };
}

export function draftsFromReport(r: LabReportResult): LabDraft[] {
  return r.tests.map((t) => {
    const cat = findLabTest(t.test_name);
    const parsed = parseRange(t.ref_range_text);
    const refLow = t.ref_low ?? parsed.low;
    const refHigh = t.ref_high ?? parsed.high;
    const valueText = t.value === null ? '' : String(t.value);
    return withFlag({
      key: newId(),
      testNameRaw: t.test_name,
      testCode: cat?.code ?? null,
      valueText,
      unit: t.unit ?? cat?.unit ?? '',
      refLow,
      refHigh,
      refText: t.ref_range_text ?? '',
      flag: t.flag,
      confidence: t.confidence,
    });
  });
}
