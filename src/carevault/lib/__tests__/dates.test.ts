import {
  daysLeftLabel,
  daysUntil,
  followUpFromPreset,
  formatDisplayDate,
  formatMonthHeading,
  fromIsoDate,
  monthBounds,
  toIsoDate,
} from '../dates';

const NOV_17 = new Date(2026, 10, 17, 15, 30);

describe('date formatting', () => {
  it('formats as dd MMM yyyy', () => {
    expect(formatDisplayDate('2026-11-17')).toBe('17 Nov 2026');
    expect(formatDisplayDate('2026-01-05')).toBe('05 Jan 2026');
  });
  it('returns empty string for empty or invalid input', () => {
    expect(formatDisplayDate(null)).toBe('');
    expect(formatDisplayDate('not-a-date')).toBe('');
  });
  it('formats month headings', () => {
    expect(formatMonthHeading('2026-11-17')).toBe('November 2026');
  });
  it('parses ISO dates in local time without day shift', () => {
    const d = fromIsoDate('2026-11-17');
    expect(d?.getDate()).toBe(17);
    expect(toIsoDate(d as Date)).toBe('2026-11-17');
  });
});

describe('daysUntil', () => {
  it('counts calendar days regardless of time of day', () => {
    expect(daysUntil('2026-11-17', NOV_17)).toBe(0);
    expect(daysUntil('2026-11-18', NOV_17)).toBe(1);
    expect(daysUntil('2026-12-17', NOV_17)).toBe(30);
    expect(daysUntil('2026-11-10', NOV_17)).toBe(-7);
  });
  it('labels days', () => {
    expect(daysLeftLabel(0)).toBe('Today');
    expect(daysLeftLabel(1)).toBe('Tomorrow');
    expect(daysLeftLabel(9)).toBe('In 9 days');
    expect(daysLeftLabel(-3)).toBe('3 days ago');
  });
});

describe('follow-up presets', () => {
  it('adds weeks and months from the base date', () => {
    expect(followUpFromPreset('1w', NOV_17)).toBe('2026-11-24');
    expect(followUpFromPreset('2w', NOV_17)).toBe('2026-12-01');
    expect(followUpFromPreset('1m', NOV_17)).toBe('2026-12-17');
    expect(followUpFromPreset('3m', NOV_17)).toBe('2027-02-17');
  });
  it('clamps month-end correctly', () => {
    expect(followUpFromPreset('1m', new Date(2026, 0, 31))).toBe('2026-02-28');
  });
});

describe('monthBounds', () => {
  it('returns [start, end) for the current and previous month', () => {
    expect(monthBounds(NOV_17)).toEqual({ start: '2026-11-01', end: '2026-12-01' });
    expect(monthBounds(NOV_17, -1)).toEqual({ start: '2026-10-01', end: '2026-11-01' });
    expect(monthBounds(new Date(2026, 0, 15), -1)).toEqual({
      start: '2025-12-01',
      end: '2026-01-01',
    });
  });
});
