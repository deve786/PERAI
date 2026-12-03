import { formatMonthHeading } from '@cv/lib/dates';

import { groupByMonth } from '../homeQueries';

describe('groupByMonth', () => {
  it('groups newest-first visits under month headings, preserving order', () => {
    const rows = [
      { id: 'a', visitDate: '2026-11-17' },
      { id: 'b', visitDate: '2026-11-02' },
      { id: 'c', visitDate: '2026-10-28' },
    ];
    const groups = groupByMonth(rows, formatMonthHeading);
    expect(groups.map((g) => g.heading)).toEqual(['November 2026', 'October 2026']);
    expect(groups[0].items.map((r) => r.id)).toEqual(['a', 'b']);
    expect(groups[1].items.map((r) => r.id)).toEqual(['c']);
  });

  it('returns no groups for no visits', () => {
    expect(groupByMonth([], formatMonthHeading)).toEqual([]);
  });
});
