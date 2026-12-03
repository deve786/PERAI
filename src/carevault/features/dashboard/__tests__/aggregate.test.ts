import {
  adherencePercent,
  dotCalendar,
  percentChange,
  spendByCategory,
  spendPerMonth,
  topN,
  visitsPerMonth,
  yearTotal,
} from '../aggregate';

describe('dashboard aggregations', () => {
  it('counts visits per month for the chosen year only', () => {
    const v = visitsPerMonth(['2026-01-05', '2026-01-20', '2026-11-18', '2025-11-01'], 2026);
    expect(v[0]).toBe(2);
    expect(v[10]).toBe(1);
    expect(v.reduce((a, b) => a + b, 0)).toBe(3);
  });

  it('ranks top hospitals and ignores blanks', () => {
    expect(topN(['A', 'B', 'A', null, 'C', 'B', 'A'])).toEqual([
      { name: 'A', count: 3 },
      { name: 'B', count: 2 },
      { name: 'C', count: 1 },
    ]);
  });

  const exp = [
    { paidOn: '2026-01-10', amount: 30000, category: 'consultation' },
    { paidOn: '2026-01-11', amount: 15000, category: 'lab' },
    { paidOn: '2026-03-01', amount: 50000, category: 'medicine' },
    { paidOn: '2025-03-01', amount: 40000, category: 'medicine' },
  ];

  it('totals spending by month, category and year', () => {
    expect(spendPerMonth(exp, 2026)[0]).toBe(45000);
    expect(spendPerMonth(exp, 2026)[2]).toBe(50000);
    expect(spendByCategory(exp, 2026)).toEqual([
      { category: 'medicine', amount: 50000 },
      { category: 'consultation', amount: 30000 },
      { category: 'lab', amount: 15000 },
    ]);
    expect(yearTotal(exp, 2026)).toBe(95000);
    expect(yearTotal(exp, 2025)).toBe(40000);
    expect(percentChange(95000, 40000)).toBe(138);
    expect(percentChange(100, 0)).toBeNull();
  });

  it('computes adherence ignoring pending doses', () => {
    expect(adherencePercent(['taken', 'taken', 'missed', 'pending'])).toBe(67);
    expect(adherencePercent(['pending'])).toBeNull();
    expect(adherencePercent(['taken', 'skipped'])).toBe(50);
  });

  it('builds the dot calendar', () => {
    const today = new Date('2026-11-18T12:00:00');
    const at = (d: string, h: number) =>
      new Date(`${d}T${String(h).padStart(2, '0')}:00:00`).toISOString();
    const cal = dotCalendar(
      [
        { scheduledAt: at('2026-11-18', 8), status: 'taken' },
        { scheduledAt: at('2026-11-18', 21), status: 'taken' },
        { scheduledAt: at('2026-11-17', 8), status: 'missed' },
        { scheduledAt: at('2026-11-17', 21), status: 'taken' },
      ],
      3,
      today,
    );
    expect(cal.map((c) => c.state)).toEqual(['none', 'some', 'all']);
  });
});
