import { defaultChecklist, parseJsonArray, prepReminderAt, sinceLastVisit } from '../model';

describe('sinceLastVisit', () => {
  const base = {
    sinceDay: '2026-10-01',
    medicines: [
      {
        name: 'Dolo 650',
        startDate: '2026-10-05',
        status: 'active',
        updatedAt: '2026-10-05T00:00:00Z',
      },
      {
        name: 'Pan 40',
        startDate: '2026-08-01',
        status: 'completed',
        updatedAt: '2026-10-20T00:00:00Z',
      },
      {
        name: 'Old',
        startDate: '2026-01-01',
        status: 'stopped',
        updatedAt: '2026-02-01T00:00:00Z',
      },
    ],
    adherence: 86,
    labs: [
      { name: 'HbA1c', value: '7.2 %', flag: 'high', testedOn: '2026-11-10' },
      { name: 'TSH', value: '2.1', flag: 'normal', testedOn: '2026-11-10' },
      { name: 'FBS', value: '120', flag: 'high', testedOn: '2026-09-01' },
    ],
    vitals: [{ label: 'BP', average: '128/84', count: 12 }],
    symptoms: [
      { symptom: 'Cough', severity: 3, loggedAt: '2026-11-01T08:00:00Z' },
      { symptom: 'Old pain', severity: 2, loggedAt: '2026-09-01T08:00:00Z' },
    ],
  };

  it('lists what started, stopped, new labs, vitals and symptoms since the last visit', () => {
    const s = sinceLastVisit(base);
    expect(s.started).toEqual(['Dolo 650']);
    expect(s.stopped).toEqual(['Pan 40']);
    expect(s.newLabs.map((l) => l.name)).toEqual(['HbA1c', 'TSH']);
    expect(s.symptoms).toEqual([{ symptom: 'Cough', severity: 3 }]);
    expect(s.lines.join('\n')).toContain('1 outside the report range: HbA1c');
    expect(s.lines.join('\n')).toContain('Doses taken: 86%');
    expect(s.lines.join('\n')).toContain('BP: average 128/84 (12 readings)');
  });

  it('says so when nothing changed', () => {
    const s = sinceLastVisit({
      sinceDay: '2026-11-01',
      medicines: [],
      adherence: null,
      labs: [],
      vitals: [],
      symptoms: [],
    });
    expect(s.lines).toEqual(['Nothing new recorded since the last visit.']);
  });
});

describe('defaultChecklist', () => {
  it('builds items from the context', () => {
    const c = defaultChecklist({
      opNumber: '48213',
      hasPrescription: true,
      activeMedicines: 2,
      lastVisitText: 'Review with FBS, lipid profile',
    });
    const t = c.map((x) => x.text).join('\n');
    expect(t).toContain('OP no. 48213');
    expect(t).toContain('previous prescription');
    expect(t).toContain('Fasting test');
    expect(t).toContain('medicines list');
    expect(c.every((x) => !x.done)).toBe(true);
  });
  it('skips fasting when no fasting test is mentioned', () => {
    const c = defaultChecklist({
      opNumber: null,
      hasPrescription: false,
      activeMedicines: 0,
      lastVisitText: 'review after 2 weeks',
    });
    expect(c.map((x) => x.text).join(' ')).not.toContain('Fasting');
  });
});

describe('helpers', () => {
  it('reminds 2 days before at 9 AM', () => {
    const d = prepReminderAt('2026-12-02');
    expect([d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours()]).toEqual([
      2026, 11, 30, 9,
    ]);
  });
  it('parses JSON arrays safely', () => {
    expect(parseJsonArray('[1,2]')).toEqual([1, 2]);
    expect(parseJsonArray('{bad')).toEqual([]);
    expect(parseJsonArray(null)).toEqual([]);
  });
});
