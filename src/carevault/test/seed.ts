/** Test-only: deterministic sample records for tool tests and the assistant eval. */
import type { DatabaseSync } from 'node:sqlite';

const T = '2026-11-01T00:00:00.000Z';

export const IDS = {
  me: 'p-me',
  mother: 'p-mother',
  taluk: 'h-taluk',
  kims: 'h-kims',
  drSuresh: 'd-suresh',
  drAnitha: 'd-anitha',
  v1: 'v-2026-03-12',
  v2: 'v-2026-06-20',
  v3: 'v-2026-10-05',
  vMother: 'v-mother-1',
  medDolo: 'm-dolo',
  medGlycomet: 'm-glycomet',
  medPan: 'm-pan',
  medMother: 'm-mother',
};

export function seed(raw: DatabaseSync): void {
  const ins = (table: string, row: Record<string, unknown>) => {
    const cols = Object.keys(row);
    raw
      .prepare(`INSERT INTO ${table} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`)
      .run(...cols.map((c) => row[c] as string | number | null));
  };
  const base = (id: string) => ({ id, created_at: T, updated_at: T });

  ins('profiles', {
    ...base(IDS.me),
    name: 'Asha Menon',
    relation: 'self',
    dob: '1992-05-20',
    gender: 'Female',
    blood_group: 'B+',
    allergies: 'Penicillin',
    chronic_conditions: 'Type 2 diabetes',
    phone: '9895011122',
    color: '#3E7A5A',
    is_default: 1,
  });
  ins('profiles', {
    ...base(IDS.mother),
    name: 'Lakshmi Devi',
    relation: 'mother',
    color: '#2563EB',
    is_default: 0,
    blood_group: 'O+',
  });
  ins('hospitals', { ...base(IDS.taluk), name: 'Taluk Hospital Ottapalam', place: 'Ottapalam' });
  ins('hospitals', {
    ...base(IDS.kims),
    name: 'Kerala Institute of Medical Sciences',
    place: 'Thiruvananthapuram',
  });
  ins('doctors', {
    ...base(IDS.drSuresh),
    name: 'Dr. Suresh Kumar',
    department: 'General Medicine',
    hospital_id: IDS.taluk,
  });
  ins('doctors', {
    ...base(IDS.drAnitha),
    name: 'Dr. Anitha K',
    department: 'Endocrinology',
    hospital_id: IDS.kims,
  });

  ins('visits', {
    ...base(IDS.v1),
    profile_id: IDS.me,
    hospital_id: IDS.taluk,
    doctor_id: IDS.drSuresh,
    op_number: '48213',
    visit_date: '2026-03-12',
    department: 'General Medicine',
    visit_type: 'op',
    reason: 'Fever and cough',
    diagnosis: 'Viral fever',
    follow_up_source: 'manual',
  });
  ins('visits', {
    ...base(IDS.v2),
    profile_id: IDS.me,
    hospital_id: IDS.kims,
    doctor_id: IDS.drAnitha,
    op_number: 'KH-77102',
    visit_date: '2026-06-20',
    department: 'Endocrinology',
    visit_type: 'op',
    diagnosis: 'Type 2 diabetes',
    follow_up_date: '2026-12-02',
    follow_up_source: 'suggested',
  });
  ins('visits', {
    ...base(IDS.v3),
    profile_id: IDS.me,
    hospital_id: IDS.taluk,
    doctor_id: IDS.drSuresh,
    op_number: '48990',
    visit_date: '2026-10-05',
    department: 'General Medicine',
    visit_type: 'follow_up',
    reason: 'Knee pain',
    follow_up_source: 'manual',
  });
  ins('visits', {
    ...base(IDS.vMother),
    profile_id: IDS.mother,
    hospital_id: IDS.taluk,
    doctor_id: IDS.drSuresh,
    op_number: '50001',
    visit_date: '2026-09-01',
    diagnosis: 'Hypertension',
    follow_up_source: 'manual',
  });

  ins('documents', {
    ...base('doc-1'),
    visit_id: IDS.v1,
    profile_id: IDS.me,
    type: 'prescription',
    file_path: 'documents/x.jpg',
    mime_type: 'image/jpeg',
    ocr_text: 'Tab Dolo 650 1-0-1 x 5 days. Review after 1 week. Patient Asha Menon ph 9895011122',
  });
  ins('documents', {
    ...base('doc-2'),
    visit_id: IDS.v2,
    profile_id: IDS.me,
    type: 'lab_report',
    file_path: 'documents/y.jpg',
    mime_type: 'image/jpeg',
    ocr_text: 'HbA1c 7.2 % (4.0 - 5.6)',
  });

  ins('medicines', {
    ...base(IDS.medDolo),
    profile_id: IDS.me,
    visit_id: IDS.v1,
    name: 'Dolo 650',
    generic_name: 'Paracetamol',
    strength: '650 mg',
    frequency_pattern: '1-0-1',
    times_per_day: 2,
    slots: '["morning","night"]',
    food_timing: 'after_food',
    start_date: '2026-03-12',
    end_date: '2026-03-16',
    duration_days: 5,
    status: 'completed',
  });
  ins('medicines', {
    ...base(IDS.medGlycomet),
    profile_id: IDS.me,
    visit_id: IDS.v2,
    name: 'Glycomet GP 1',
    generic_name: 'Metformin + Glimepiride',
    strength: '500 mg + 1 mg',
    frequency_pattern: '1-0-1',
    times_per_day: 2,
    slots: '["morning","night"]',
    food_timing: 'after_food',
    start_date: '2026-06-20',
    is_ongoing: 1,
    status: 'active',
  });
  ins('medicines', {
    ...base(IDS.medPan),
    profile_id: IDS.me,
    visit_id: IDS.v2,
    name: 'Pan 40',
    generic_name: 'Pantoprazole',
    strength: '40 mg',
    frequency_pattern: '1-0-0',
    times_per_day: 1,
    slots: '["morning"]',
    food_timing: 'before_food',
    start_date: '2026-06-20',
    is_ongoing: 1,
    status: 'active',
  });
  ins('medicines', {
    ...base(IDS.medMother),
    profile_id: IDS.mother,
    visit_id: IDS.vMother,
    name: 'Telma 40',
    strength: '40 mg',
    frequency_pattern: '1-0-0',
    times_per_day: 1,
    slots: '["morning"]',
    start_date: '2026-09-01',
    status: 'active',
  });

  // Dose history for Glycomet: last 7 days, 12 taken, 1 skipped, 1 missed
  const now = new Date();
  let n = 0;
  for (let d = 1; d <= 7; d++) {
    for (const h of [8, 21]) {
      const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() - d, h).toISOString();
      const status = n === 3 ? 'skipped' : n === 9 ? 'missed' : 'taken';
      ins('dose_logs', {
        ...base(`dl-${n}`),
        medicine_id: IDS.medGlycomet,
        profile_id: IDS.me,
        scheduled_at: at,
        slot: h === 8 ? 'morning' : 'night',
        status,
      });
      n++;
    }
  }

  const lab = (
    id: string,
    code: string | null,
    name: string,
    v: number | null,
    unit: string,
    lo: number | null,
    hi: number | null,
    flag: string,
    on: string,
    visit: string | null,
    profile = IDS.me,
    text: string | null = null,
  ) =>
    ins('lab_values', {
      ...base(id),
      profile_id: profile,
      test_code: code,
      test_name_raw: name,
      value_numeric: v,
      value_text: text,
      unit,
      ref_low: lo,
      ref_high: hi,
      flag,
      tested_on: on,
      visit_id: visit,
    });
  lab('l-a1c-1', 'HBA1C', 'HbA1c', 6.8, '%', 4, 5.6, 'high', '2026-01-15', null);
  lab('l-a1c-2', 'HBA1C', 'HbA1c', 7.2, '%', 4, 5.6, 'high', '2026-06-18', IDS.v2);
  lab('l-a1c-3', 'HBA1C', 'HbA1c', 6.5, '%', 4, 5.6, 'high', '2026-10-30', null);
  lab('l-fbs-1', 'FBS', 'Fasting blood sugar', 132, 'mg/dL', 70, 100, 'high', '2026-06-18', IDS.v2);
  lab('l-tsh-1', 'TSH', 'TSH', 2.1, 'µIU/mL', 0.4, 4, 'normal', '2026-06-18', IDS.v2);
  lab(
    'l-hiv-1',
    null,
    'HIV I & II',
    null,
    '',
    null,
    null,
    'normal',
    '2026-06-18',
    IDS.v2,
    IDS.me,
    'Non-reactive',
  );
  lab(
    'l-mother',
    'HB',
    'Hemoglobin',
    10.5,
    'g/dL',
    12,
    16,
    'low',
    '2026-09-01',
    IDS.vMother,
    IDS.mother,
  );

  const vital = (
    id: string,
    type: string,
    v1: number,
    v2: number | null,
    unit: string,
    at: string,
    ctx: string | null = null,
  ) =>
    ins('vitals', {
      ...base(id),
      profile_id: IDS.me,
      type,
      value_1: v1,
      value_2: v2,
      unit,
      measured_at: at,
      context: ctx,
      source: 'manual',
    });
  vital('vt-bp-1', 'bp', 130, 85, 'mmHg', '2026-11-10T08:00:00.000Z');
  vital('vt-bp-2', 'bp', 126, 82, 'mmHg', '2026-11-11T08:00:00.000Z');
  vital('vt-bp-3', 'bp', 138, 88, 'mmHg', '2026-11-12T08:00:00.000Z');
  vital('vt-sugar-1', 'sugar', 118, null, 'mg/dL', '2026-11-12T07:00:00.000Z', 'fasting');
  vital('vt-w-1', 'weight', 68.5, null, 'kg', '2026-11-12T07:30:00.000Z');

  const exp = (
    id: string,
    visit: string,
    cat: string,
    paise: number,
    on: string,
    profile = IDS.me,
  ) =>
    ins('expenses', {
      ...base(id),
      visit_id: visit,
      profile_id: profile,
      category: cat,
      amount: paise,
      paid_on: on,
    });
  exp('e1', IDS.v1, 'consultation', 1000, '2026-03-12');
  exp('e2', IDS.v1, 'medicine', 12050, '2026-03-12');
  exp('e3', IDS.v2, 'consultation', 50000, '2026-06-20');
  exp('e4', IDS.v2, 'lab', 120000, '2026-06-18');
  exp('e5', IDS.v3, 'consultation', 1000, '2026-10-05');
  exp('e6', IDS.vMother, 'consultation', 20000, '2026-09-01', IDS.mother);

  // Search index rows (normally written by reindexVisit)
  for (const v of [IDS.v1, IDS.v2, IDS.v3, IDS.vMother]) {
    raw.exec(`INSERT INTO search_index (visit_id, content)
      SELECT v.id, coalesce(v.op_number,'')||' '||coalesce(h.name,'')||' '||coalesce(d.name,'')||' '||coalesce(v.department,'')||' '||coalesce(v.reason,'')||' '||coalesce(v.diagnosis,'')||' '||
        coalesce((SELECT group_concat(m.name || ' ' || coalesce(m.generic_name,''), ' ') FROM medicines m WHERE m.visit_id = v.id),'')||' '||
        coalesce((SELECT group_concat(doc.ocr_text, ' ') FROM documents doc WHERE doc.visit_id = v.id),'')
      FROM visits v LEFT JOIN hospitals h ON h.id = v.hospital_id LEFT JOIN doctors d ON d.id = v.doctor_id WHERE v.id = '${v}'`);
  }
}
