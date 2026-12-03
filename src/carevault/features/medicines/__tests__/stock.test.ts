import { daysOfStockLeft, decrementStock, doseUnits, refillDue, unitsPerDay } from '../stock';

describe('doseUnits', () => {
  it.each([
    ['1', 1],
    ['2', 2],
    ['½', 0.5],
    ['1½', 1.5],
    ['5 ml', 5],
    ['1/2', 0.5],
  ])('"%s" = %d', (t, n) => expect(doseUnits(t)).toBe(n));
  it('is null for unknown text', () => {
    expect(doseUnits(null)).toBeNull();
    expect(doseUnits('as directed')).toBeNull();
  });
});

describe('stock', () => {
  it('decrements by the dose and never goes below zero', () => {
    expect(decrementStock(10, '1')).toBe(9);
    expect(decrementStock(10, '½')).toBe(9.5);
    expect(decrementStock(0.5, '1')).toBe(0);
    expect(decrementStock(null, '1')).toBeNull();
    expect(decrementStock(5, null)).toBe(4);
  });

  it('computes days left from units per day', () => {
    expect(unitsPerDay(2, '1')).toBe(2);
    expect(daysOfStockLeft(10, 2)).toBe(5);
    expect(daysOfStockLeft(null, 2)).toBeNull();
    expect(daysOfStockLeft(10, 0)).toBeNull();
  });

  it('alerts when stock covers the alert window or less', () => {
    expect(refillDue(6, 2, 3, null)).toBe(true); // 3 days left
    expect(refillDue(7, 2, 3, null)).toBe(true); // 3 days (floor)
    expect(refillDue(8, 2, 3, null)).toBe(false); // 4 days
    expect(refillDue(null, 2, 3, null)).toBe(false);
  });

  it('does not alert when the course ends before the stock runs out', () => {
    expect(refillDue(6, 2, 3, 2)).toBe(false);
    expect(refillDue(6, 2, 3, 10)).toBe(true);
  });
});
