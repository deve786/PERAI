import {
  aggregate,
  checkVital,
  formatVital,
  OUTSIDE_NOTICE,
  statsOf,
  toCanonical,
  toDisplay,
  DEFAULT_UNITS,
} from '../model';

describe('checkVital', () => {
  it.each([
    ['bp', 120, 80, null, false, null],
    ['bp', 300, 80, 'between', false, null],
    ['bp', 120, 20, 'lower number', false, null],
    ['bp', 80, 90, 'higher than', false, null],
    ['bp', 150, 95, null, true, null],
    ['bp', 185, 110, null, true, OUTSIDE_NOTICE],
    ['bp', 170, 120, null, true, OUTSIDE_NOTICE],
    ['sugar', 98, null, null, false, null],
    ['sugar', 10, null, 'between', false, null],
    ['sugar', 50, null, null, true, OUTSIDE_NOTICE],
    ['sugar', 450, null, null, true, OUTSIDE_NOTICE],
    ['sugar', 250, null, null, true, null],
    ['spo2', 97, null, null, false, null],
    ['spo2', 88, null, null, true, OUTSIDE_NOTICE],
    ['spo2', 101, null, 'between', false, null],
    ['temperature', 98.6, null, null, false, null],
    ['temperature', 105, null, null, true, OUTSIDE_NOTICE],
    ['temperature', 89, null, 'between', false, null],
    ['weight', 70, null, null, false, null],
    ['pulse', 72, null, null, false, null],
  ] as const)('%s %s/%s', (type, v1, v2, err, unusual, notice) => {
    const r = checkVital(type, v1, v2);
    if (err) expect(r.error).toContain(err);
    else expect(r.error).toBeNull();
    if (!err) {
      expect(r.unusual).toBe(unusual);
      expect(r.notice).toBe(notice);
    }
  });

  it('requires a value', () => {
    expect(checkVital('weight', null, null).error).toBeTruthy();
    expect(checkVital('bp', 120, null).error).toContain('both');
  });
});

describe('units', () => {
  const lb = { ...DEFAULT_UNITS, weight: 'lb' as const };
  const c = { ...DEFAULT_UNITS, temperature: 'C' as const };
  const mmol = { ...DEFAULT_UNITS, sugar: 'mmol/L' as const };
  it('converts for display', () => {
    expect(toDisplay('weight', 70, lb)).toEqual({ value: 154.3, unit: 'lb' });
    expect(toDisplay('temperature', 98.6, c)).toEqual({ value: 37, unit: '°C' });
    expect(toDisplay('sugar', 108, mmol)).toEqual({ value: 6, unit: 'mmol/L' });
    expect(toDisplay('sugar', 108, DEFAULT_UNITS)).toEqual({ value: 108, unit: 'mg/dL' });
  });
  it('round-trips back to canonical', () => {
    expect(toCanonical('weight', 154.3, lb)).toBeCloseTo(70, 1);
    expect(toCanonical('temperature', 37, c)).toBeCloseTo(98.6, 1);
    expect(toCanonical('sugar', 6, mmol)).toBeCloseTo(108.1, 0);
    expect(toCanonical('pulse', 72, DEFAULT_UNITS)).toBe(72);
  });
  it('formats BP as top/bottom', () => {
    expect(formatVital('bp', 120, 80, DEFAULT_UNITS)).toBe('120/80 mmHg');
    expect(formatVital('weight', 72.45, null, DEFAULT_UNITS)).toBe('72.5 kg');
  });
});

describe('aggregates', () => {
  const at = (d: string, h: number) =>
    new Date(`${d}T${String(h).padStart(2, '0')}:00:00`).toISOString();
  const rows = [
    { measuredAt: at('2026-11-16', 8), value1: 130, value2: 85 },
    { measuredAt: at('2026-11-16', 20), value1: 120, value2: 80 },
    { measuredAt: at('2026-11-17', 8), value1: 140, value2: 90 },
  ];
  it('computes stats', () => {
    expect(statsOf(rows)).toEqual({ count: 3, avg1: 130, avg2: 85, min1: 120, max1: 140 });
    expect(statsOf([]).avg1).toBeNull();
  });
  it('averages per day and per week', () => {
    const daily = aggregate(rows, 'daily_avg');
    expect(daily).toEqual([
      { key: '2026-11-16', value1: 125, value2: 82.5, count: 2 },
      { key: '2026-11-17', value1: 140, value2: 90, count: 1 },
    ]);
    expect(aggregate(rows, 'weekly_avg')).toHaveLength(1);
    expect(aggregate(rows, 'none')).toHaveLength(3);
  });
});
