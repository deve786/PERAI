import { draftsFromReport, emptyLabDraft, numericValue, withFlag } from '../model';

describe('lab drafts', () => {
  it('maps a report to catalog tests with ranges and flags', () => {
    const [hba1c, fbs, hiv] = draftsFromReport({
      lab_name: 'X Lab',
      report_date: '2026-11-10',
      tests: [
        {
          test_name: 'Glycated Hb',
          value: 7.2,
          unit: '%',
          ref_range_text: '4.0 - 5.6',
          ref_low: null,
          ref_high: null,
          flag: 'unknown',
          confidence: 0.9,
        },
        {
          test_name: 'FBS',
          value: '92',
          unit: null,
          ref_range_text: null,
          ref_low: null,
          ref_high: null,
          flag: 'unknown',
          confidence: 0.8,
        },
        {
          test_name: 'HIV',
          value: 'Negative',
          unit: null,
          ref_range_text: null,
          ref_low: null,
          ref_high: null,
          flag: 'normal',
          confidence: 0.7,
        },
      ],
    });
    expect(hba1c.testCode).toBe('HBA1C');
    expect(hba1c.flag).toBe('high');
    expect(hba1c.refHigh).toBe(5.6);
    expect(fbs.testCode).toBe('FBS');
    expect(fbs.flag).toBe('normal'); // catalog range used when none printed
    expect(fbs.unit).toBe('mg/dL');
    expect(hiv.testCode).toBeNull();
    expect(hiv.flag).toBe('normal'); // non-numeric keeps the report's flag
  });

  it('prefers the printed range over the catalog range', () => {
    const d = withFlag({
      ...emptyLabDraft(),
      testNameRaw: 'FBS',
      testCode: 'FBS',
      valueText: '105',
      refLow: 70,
      refHigh: 110,
    });
    expect(d.flag).toBe('normal');
  });

  it('parses numeric text', () => {
    expect(numericValue('7.2')).toBe(7.2);
    expect(numericValue('1,200')).toBe(1200);
    expect(numericValue('Positive')).toBeNull();
  });
});
