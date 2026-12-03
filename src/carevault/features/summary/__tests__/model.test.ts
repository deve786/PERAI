import {
  ageFrom,
  buildQrText,
  buildSummaryHtml,
  DEFAULT_SUMMARY_OPTIONS,
  sparklineSvg,
  type SummaryData,
} from '../model';

const data: SummaryData = {
  generatedOn: '18 Nov 2026',
  profile: {
    name: 'Asha Menon',
    age: 34,
    sex: 'Female',
    bloodGroup: 'B+',
    allergies: 'Penicillin',
    conditions: 'Asthma',
    phone: '9895011122',
  },
  medicines: [
    {
      name: 'Foracort 200',
      strength: '6/200 mcg',
      pattern: '1-0-1',
      food: null,
      since: '2 Nov 2026',
      sos: false,
    },
    { name: 'Asthalin', strength: '100 mcg', pattern: null, food: null, since: null, sos: true },
  ],
  visits: [
    {
      date: '13 Apr 2026',
      hospital: 'Institute of Pulmonology',
      doctor: 'Dr. A.K. Abdul Khader',
      department: 'Pulmonology',
      diagnosis: 'Nasobronchial allergy',
    },
  ],
  abnormalLabs: [
    { date: '10 Nov 2026', test: 'HbA1c', value: '7.2 %', range: '4.0 - 5.6', flag: 'High' },
  ],
  trends: [
    {
      name: 'HbA1c',
      unit: '%',
      points: [
        { date: 'Jan', value: 6.8 },
        { date: 'Nov', value: 7.2 },
      ],
    },
  ],
  vitals: [{ label: 'BP', latest: '130/85 mmHg', average: '128/84' }],
  notes: 'Cough at night <worse>',
  questions: ['Can I reduce the inhaler?'],
};

describe('buildSummaryHtml', () => {
  it('includes the default sections and the footer', () => {
    const html = buildSummaryHtml(data, DEFAULT_SUMMARY_OPTIONS);
    for (const s of [
      'Asha Menon',
      'Penicillin',
      'Foracort 200',
      'As needed',
      'Institute of Pulmonology',
      'HbA1c',
      '130/85',
      'Can I reduce',
      'Verify with original documents',
    ]) {
      expect(html).toContain(s);
    }
    expect(html).toContain('<svg');
  });

  it('leaves out phone and address by default, and includes them on request', () => {
    expect(buildSummaryHtml(data, DEFAULT_SUMMARY_OPTIONS)).not.toContain('9895011122');
    expect(buildSummaryHtml(data, { ...DEFAULT_SUMMARY_OPTIONS, includeContact: true })).toContain(
      '9895011122',
    );
  });

  it('drops sections that are switched off', () => {
    const html = buildSummaryHtml(data, {
      ...DEFAULT_SUMMARY_OPTIONS,
      medicines: false,
      visits: false,
      abnormalLabs: false,
      labTrends: false,
      vitals: false,
      notes: false,
      questions: false,
      allergies: false,
    });
    expect(html).not.toContain('Foracort');
    expect(html).not.toContain('Institute of Pulmonology');
    expect(html).not.toContain('Penicillin');
    expect(html).not.toContain('Can I reduce');
  });

  it('hides the name when personal details are off', () => {
    expect(buildSummaryHtml(data, { ...DEFAULT_SUMMARY_OPTIONS, personal: false })).not.toContain(
      'Asha Menon',
    );
  });

  it('escapes user text', () => {
    expect(buildSummaryHtml(data, DEFAULT_SUMMARY_OPTIONS)).toContain('&lt;worse&gt;');
  });

  it('limits recent visits to the chosen count', () => {
    const many = {
      ...data,
      visits: Array.from({ length: 12 }, (_, i) => ({ ...data.visits[0], date: `V${i}` })),
    };
    const html = buildSummaryHtml(many, DEFAULT_SUMMARY_OPTIONS);
    expect(html).toContain('V4');
    expect(html).not.toContain('V5<');
  });
});

describe('buildQrText', () => {
  it('holds the essentials in under 1,000 characters', () => {
    const t = buildQrText(data);
    expect(t.length).toBeLessThanOrEqual(1000);
    for (const s of [
      'Asha Menon',
      'B+',
      'Penicillin',
      'Foracort 200',
      'Asthalin 100 mcg as needed',
    ])
      expect(t).toContain(s);
    expect(t).not.toContain('9895011122');
  });

  it('cuts long medicine lists and says so', () => {
    const big = {
      ...data,
      medicines: Array.from({ length: 80 }, (_, i) => ({
        ...data.medicines[0],
        name: `Medicine number ${i}`,
      })),
    };
    const t = buildQrText(big);
    expect(t.length).toBeLessThanOrEqual(1000);
    expect(t).toContain('(more in app)');
  });
});

describe('helpers', () => {
  it('computes age', () => {
    expect(ageFrom('1992-05-20', new Date('2026-11-18'))).toBe(34);
    expect(ageFrom('1992-12-20', new Date('2026-11-18'))).toBe(33);
    expect(ageFrom(null)).toBeNull();
  });
  it('draws a sparkline only with 2+ points', () => {
    expect(sparklineSvg([1])).toBe('');
    expect(sparklineSvg([1, 2, 3])).toContain('polyline');
  });
});
