import { computeFlag, parseRange, toChartValue } from '../core';

describe('computeFlag', () => {
  it.each([
    [7.2, 4, 5.6, 'high'],
    [3.5, 4, 5.6, 'low'],
    [5, 4, 5.6, 'normal'],
    [4, 4, 5.6, 'normal'],
    [5.6, 4, 5.6, 'normal'],
    [250, null, 200, 'high'],
    [30, 40, null, 'low'],
  ])('value %d in [%s, %s] is %s', (v, lo, hi, flag) => {
    expect(computeFlag(v, lo, hi)).toBe(flag);
  });

  it('is unknown without a value or a range', () => {
    expect(computeFlag(null, 1, 2)).toBe('unknown');
    expect(computeFlag(5, null, null)).toBe('unknown');
  });
});

describe('parseRange', () => {
  it.each([
    ['70 - 110', 70, 110],
    ['70-110 mg/dL', 70, 110],
    ['0.4 to 4.0', 0.4, 4],
    ['< 200', null, 200],
    ['up to 5.6', null, 5.6],
    ['> 40', 40, null],
    ['1,000 - 4,000', 1000, 4000],
  ])('reads "%s"', (t, low, high) => {
    expect(parseRange(t)).toEqual({ low, high });
  });

  it('returns nulls for text with no range', () => {
    expect(parseRange('Negative')).toEqual({ low: null, high: null });
    expect(parseRange(null)).toEqual({ low: null, high: null });
  });
});

describe('toChartValue', () => {
  it('converts glucose mmol/L to mg/dL', () => {
    expect(toChartValue('FBS', 'mmol/L', 5.5)).toBeCloseTo(99.09, 1);
  });
  it('converts cholesterol and creatinine', () => {
    expect(toChartValue('CHOL', 'mmol/L', 5)).toBeCloseTo(193.35, 1);
    expect(toChartValue('CREAT', 'µmol/L', 88.4)).toBeCloseTo(1, 1);
  });
  it('leaves values already in the chart unit and unknown tests alone', () => {
    expect(toChartValue('FBS', 'mg/dL', 99)).toBe(99);
    expect(toChartValue(null, 'mg/dL', 12)).toBe(12);
    expect(toChartValue('XYZ', 'mmol/L', 3)).toBe(3);
  });
});
