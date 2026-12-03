import { detectFollowUp, followUpFromParsed } from '../followUp';

const base = '2026-11-18';

describe('detectFollowUp', () => {
  it.each([
    ['Review after 2 weeks', 14, '2026-12-02'],
    ['review after 1 week', 7, '2026-11-25'],
    ['Review in 10 days', 10, '2026-11-28'],
    ['Come after 1 month', 30, '2026-12-18'],
    ['F/U after 3 days', 3, '2026-11-21'],
    ['Follow up after 2 wks', 14, '2026-12-02'],
    ['After 1 month for review', 30, '2026-12-18'],
    ['Review 1/52', 7, '2026-11-25'],
    ['review 2/52', 14, '2026-12-02'],
    ['review 1/12', 30, '2026-12-18'],
  ])('reads "%s"', (text, days, date) => {
    const r = detectFollowUp(text, base);
    expect(r?.afterDays).toBe(days);
    expect(r?.date).toBe(date);
  });

  it('reads an explicit future date', () => {
    expect(detectFollowUp('Review on 25/12/2026', base)).toMatchObject({
      date: '2026-12-25',
      afterDays: null,
    });
  });

  it('ignores past dates and unrelated text', () => {
    expect(detectFollowUp('Review on 01/01/2026', base)).toBeNull();
    expect(detectFollowUp('Tab Dolo 650 1-0-1 x 5 days', base)).toBeNull();
    expect(detectFollowUp('', base)).toBeNull();
  });

  it('does not take a bare 5/7 dose duration for a follow-up', () => {
    expect(detectFollowUp('Tab Pan 5/7', base)).toBeNull();
  });
});

describe('followUpFromParsed', () => {
  it('prefers an explicit date, then after_days, then the phrase', () => {
    expect(
      followUpFromParsed({ after_days: null, date: '2026-12-05', text_as_written: 'x' }, base)
        ?.date,
    ).toBe('2026-12-05');
    expect(
      followUpFromParsed({ after_days: 14, date: null, text_as_written: 'x' }, base)?.date,
    ).toBe('2026-12-02');
    expect(
      followUpFromParsed(
        { after_days: null, date: null, text_as_written: 'review after 1 week' },
        base,
      )?.date,
    ).toBe('2026-11-25');
    expect(followUpFromParsed(null, base)).toBeNull();
  });
});
