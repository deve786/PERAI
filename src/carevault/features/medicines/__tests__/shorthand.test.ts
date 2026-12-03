import {
  endDateFor,
  normalizeForm,
  parseDuration,
  parseFoodTiming,
  parseFrequency,
  splitFormPrefix,
  totalDoses,
} from '../shorthand';

describe('parseFrequency', () => {
  it.each([
    ['1-0-1', '1-0-1', ['morning', 'night']],
    ['1-1-1', '1-1-1', ['morning', 'afternoon', 'night']],
    ['0-0-1', '0-0-1', ['night']],
    ['1-0-0', '1-0-0', ['morning']],
    ['0-1-0', '0-1-0', ['afternoon']],
    ['1-1-1-1', '1-1-1-1', ['morning', 'afternoon', 'evening', 'night']],
    ['1-0-0-1', '1-0-0-1', ['morning', 'night']],
    ['Tab Dolo 650 1-0-1 x 5 days', '1-0-1', ['morning', 'night']],
    ['½-0-½', '½-0-½', ['morning', 'night']],
    ['OD', '1-0-0', ['morning']],
    ['BD', '1-0-1', ['morning', 'night']],
    ['BID', '1-0-1', ['morning', 'night']],
    ['TDS', '1-1-1', ['morning', 'afternoon', 'night']],
    ['TID', '1-1-1', ['morning', 'afternoon', 'night']],
    ['QID', '1-1-1-1', ['morning', 'afternoon', 'evening', 'night']],
    ['HS', '0-0-1', ['night']],
  ])('reads "%s"', (text, pattern, slots) => {
    const r = parseFrequency(text);
    expect(r.pattern).toBe(pattern);
    expect(r.slots).toEqual(slots);
    expect(r.timesPerDay).toBe(slots.length);
    expect(r.isSos).toBe(false);
  });

  it('keeps half doses', () => {
    expect(parseFrequency('½-0-½').amounts).toEqual([0.5, 0.5]);
  });

  it.each(['SOS', 'sos if fever', 'PRN', 'as needed', 'when needed'])('marks "%s" as SOS', (t) => {
    const r = parseFrequency(t);
    expect(r.isSos).toBe(true);
    expect(r.slots).toEqual([]);
    expect(r.timesPerDay).toBe(0);
  });

  it('returns nothing for text without a frequency', () => {
    const r = parseFrequency('Tab Pan 40 after food');
    expect(r.pattern).toBeNull();
    expect(r.timesPerDay).toBe(0);
  });
});

describe('parseDuration', () => {
  it.each([
    ['x 5 days', 5],
    ['x5d', 5],
    ['X 7 days', 7],
    ['5/7', 5],
    ['10/7', 10],
    ['1/52', 7],
    ['2/52', 14],
    ['1/12', 30],
    ['2/12', 60],
    ['for 2 weeks', 14],
    ['for 3 days', 3],
    ['1 month', 30],
    ['10 days', 10],
    ['x 2 wks', 14],
  ])('reads "%s" as %i days', (text, days) => {
    expect(parseDuration(text)).toBe(days);
  });

  it('returns null when there is no duration', () => {
    expect(parseDuration('1-0-1 after food')).toBeNull();
  });
});

describe('food timing and forms', () => {
  it.each([
    ['after food', 'after_food'],
    ['PC', 'after_food'],
    ['before food', 'before_food'],
    ['AC', 'before_food'],
    ['with food', 'with_food'],
    ['empty stomach', 'empty_stomach'],
    ['1-0-1', 'any'],
  ])('timing of "%s"', (t, expected) => {
    expect(parseFoodTiming(t)).toBe(expected);
  });

  it.each([
    ['Tab', 'tablet'],
    ['Cap.', 'capsule'],
    ['Syp', 'syrup'],
    ['Inj', 'injection'],
    ['gtt', 'drops'],
    ['Oint', 'ointment'],
    ['xyz', 'other'],
  ])('form of "%s"', (w, f) => {
    expect(normalizeForm(w)).toBe(f);
  });

  it('splits a form prefix from the name', () => {
    expect(splitFormPrefix('Tab. Dolo 650')).toEqual({ form: 'tablet', name: 'Dolo 650' });
    expect(splitFormPrefix('Syp Ascoril LS')).toEqual({ form: 'syrup', name: 'Ascoril LS' });
    expect(splitFormPrefix('Pan 40')).toEqual({ form: null, name: 'Pan 40' });
  });
});

describe('course length', () => {
  it('counts the first day as day 1', () => {
    expect(endDateFor('2026-11-18', 5)).toBe('2026-11-22');
    expect(endDateFor('2026-11-30', 3)).toBe('2026-12-02');
  });

  it('1-0-1 for 5 days is 10 doses', () => {
    expect(totalDoses(parseFrequency('1-0-1'), 5)).toBe(10);
  });
});
