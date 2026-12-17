import {
  extractOpTicketFields,
  type KnownDoctor,
  type KnownHospital,
} from '../extractOpTicketFields';

const known: KnownHospital[] = [
  { id: 'h1', name: 'Taluk Hospital Ottapalam' },
  { id: 'h2', name: 'Kerala Institute of Medical Sciences' },
  { id: 'h3', name: 'Sree Skin & Health Clinic' },
];

describe('extractOpTicketFields', () => {
  it('reads a typical printed OP ticket', () => {
    const text = `GOVT TALUK HOSPITAL OTTAPALAM
OUT PATIENT TICKET
OP No: 48213
Date: 17/11/2026
Name: Anil Kumar   Age: 34
Department: General Medicine
Fee: Rs. 10`;
    expect(extractOpTicketFields(text, known)).toEqual({
      opNumber: '48213',
      date: '2026-11-17',
      hospitalId: 'h1',
      department: 'General Medicine',
      feePaise: 1000,
    });
  });

  it('reads a ticket whose labels and values come out on separate lines', () => {
    const text = `GOVERNMENT TALUK HOSPITAL
OTTAPALAM
OP TICKET
OP No
48213
Date
17/11/2026
Department
General Medicine
Fee
10`;
    const got = extractOpTicketFields(text, known);
    expect(got.opNumber).toBe('48213');
    expect(got.date).toBe('2026-11-17');
    expect(got.hospitalId).toBe('h1');
    expect(got.department).toBe('General Medicine');
    expect(got.feePaise).toBe(1000);
  });

  it.each([
    ['OP NO. 55012', '55012'],
    ['O.P. No : 7781', '7781'],
    ['OP Number 90210', '90210'],
    ['UHID: MH-2231-09', 'MH-2231-09'],
    ['Reg No 1190/24', '1190/24'],
    ['MRD No: 88-4410', '88-4410'],
    ['op no # 123456', '123456'],
  ])('detects the number in "%s"', (line, expected) => {
    expect(extractOpTicketFields(`HOSPITAL\n${line}`, []).opNumber).toBe(expected);
  });

  it('prefers OP No over UHID when both are present', () => {
    const text = 'UHID: 99887766\nOP No: 4521';
    expect(extractOpTicketFields(text, []).opNumber).toBe('4521');
  });

  it('does not treat a label word as the number', () => {
    expect(extractOpTicketFields('OP No Date 12/01/2026', []).opNumber).toBeUndefined();
  });

  it.each([
    ['Date: 05-03-2026', '2026-03-05'],
    ['Visit date 5.3.26', '2026-03-05'],
    ['17 Nov 2026', '2026-11-17'],
    ['Reg. Date: 01-Jan-2025', '2025-01-01'],
    ['Dt: 31/12/2026', '2026-12-31'],
  ])('parses the date in "%s"', (line, iso) => {
    expect(extractOpTicketFields(line, []).date).toBe(iso);
  });

  it('ignores impossible dates and dates of birth', () => {
    expect(extractOpTicketFields('Date: 31/02/2026', []).date).toBeUndefined();
    expect(extractOpTicketFields('DOB: 14/05/1990\nVisit Date: 02/11/2026', []).date).toBe(
      '2026-11-02',
    );
  });

  it('matches a saved hospital case-insensitively', () => {
    const r = extractOpTicketFields('taluk hospital ottapalam\nop no 12345', known);
    expect(r.hospitalId).toBe('h1');
    expect(r.hospitalName).toBeUndefined();
  });

  it('tolerates a one-letter OCR typo in the hospital name', () => {
    const r = extractOpTicketFields('TALUK HOSPITAL OTTAPALAN\nOP No 1234', [
      { id: 'h1', name: 'Taluk Hospital Ottapalam' },
    ]);
    expect(r.hospitalId).toBe('h1');
  });

  it('does not match a different hospital with only generic words in common', () => {
    const r = extractOpTicketFields('CITY GENERAL HOSPITAL', known);
    expect(r.hospitalId).toBeUndefined();
  });

  it('suggests the first ALL-CAPS hospital-like line when nothing matches', () => {
    const r = extractOpTicketFields(
      'Patient Registration\nSUNRISE MULTISPECIALITY HOSPITAL\nOP No 777',
      known,
    );
    expect(r.hospitalId).toBeUndefined();
    expect(r.hospitalName).toBe('SUNRISE MULTISPECIALITY HOSPITAL');
  });

  it('does not suggest mixed-case lines as hospital names', () => {
    expect(
      extractOpTicketFields('Visit the Hospital desk for help', []).hospitalName,
    ).toBeUndefined();
  });

  it.each([
    ['Dept: Ortho', 'Orthopaedics'],
    ['Department - ENT', 'ENT'],
    ['OPD: Paediatrics', 'Paediatrics'],
    ['Speciality: Gynaecology', 'Gynaecology'],
    ['Dermatology OPD', 'Dermatology'],
    ['Dept of Cardiology', 'Cardiology'],
    ['Eye OPD', 'Ophthalmology'],
  ])('maps "%s" to %s', (line, dept) => {
    expect(extractOpTicketFields(line, []).department).toBe(dept);
  });

  it('prefers a labelled department line over a stray keyword', () => {
    const text = 'Surgery camp notice\nDepartment: Dental';
    expect(extractOpTicketFields(text, []).department).toBe('Dental');
  });

  it.each([
    ['Amount: ₹ 300', 30000],
    ['Fee Rs 1,250.50', 125050],
    ['INR 80', 8000],
    ['Consultation Fees: 150', 15000],
  ])('reads the fee in "%s"', (line, paise) => {
    expect(extractOpTicketFields(line, []).feePaise).toBe(paise);
  });

  it('returns an empty object for unrelated text', () => {
    expect(extractOpTicketFields('hello world\nnothing useful here', known)).toEqual({});
    expect(extractOpTicketFields('', known)).toEqual({});
  });

  it('copes with messy OCR spacing and Windows line endings', () => {
    const text =
      'KERALA   INSTITUTE OF MEDICAL SCIENCES\r\nOP  No :   KH-77102\r\nDate : 12 / 03 / 2026\r\n';
    const r = extractOpTicketFields(text, known);
    expect(r).toMatchObject({ opNumber: 'KH-77102', date: '2026-03-12', hospitalId: 'h2' });
  });

  it('suggests a mixed-case Title Case hospital name', () => {
    const r = extractOpTicketFields('Sunrise Multispeciality Hospital\nOP No 777', known);
    expect(r.hospitalName).toBe('Sunrise Multispeciality Hospital');
  });

  it('matches a saved hospital whose name is split across two lines', () => {
    const r = extractOpTicketFields('TALUK HOSPITAL\nOTTAPALAM\nOP No 12', known);
    expect(r.hospitalId).toBe('h1');
  });

  it('prefers the letterhead (top) line for the hospital name', () => {
    const r = extractOpTicketFields(
      'CITY CARE HOSPITAL\nOP No 1\nReferred to GENERAL HOSPITAL',
      [],
    );
    expect(r.hospitalName).toBe('CITY CARE HOSPITAL');
  });
});

describe('doctor extraction', () => {
  const doctors: KnownDoctor[] = [
    { id: 'd1', name: 'Dr. Suresh Kumar', hospitalId: 'h1' },
    { id: 'd2', name: 'Anitha Menon', hospitalId: 'h2' },
  ];

  it.each([
    ['Doctor: Dr. Suresh Kumar MBBS, MD', 'Dr. Suresh Kumar'],
    ['Consultant: DR ANITHA K', 'Dr. Anitha K'],
    ['Dr. Rajeev Nair  Dept: ENT', 'Dr. Rajeev Nair'],
    ['Seen by: Meera Joseph', 'Dr. Meera Joseph'],
  ])('suggests a name from "%s"', (line, name) => {
    expect(extractOpTicketFields(`OP No 1\n${line}`, [], []).doctorName).toBe(name);
  });

  it('matches a saved doctor', () => {
    const r = extractOpTicketFields('Doctor: Dr Suresh Kumar\nOP No 5', [], doctors);
    expect(r.doctorId).toBe('d1');
    expect(r.doctorName).toBeUndefined();
  });

  it('tolerates an OCR typo and a missing "Dr" title', () => {
    expect(extractOpTicketFields('Consultant: Anitha Menan', [], doctors).doctorId).toBe('d2');
    expect(extractOpTicketFields('Examined by Suresh Kumar', [], doctors).doctorId).toBe('d1');
  });

  it('does not take a hospital named after a doctor as the doctor', () => {
    expect(extractOpTicketFields("Dr. Reddy's Hospital\nOP No 1", [], []).doctorName).toBe(
      undefined,
    );
  });

  it('returns no doctor when none is printed', () => {
    const r = extractOpTicketFields('OP No 12\nDate: 17/11/2026', [], doctors);
    expect(r.doctorId).toBeUndefined();
    expect(r.doctorName).toBeUndefined();
  });
});

describe('letterhead with doctor designations', () => {
  const ticket = `Prof. Dr. A.K. ABDUL KHADER
MD, DTCD
Pulmonologist & Allergy Specialist
Professor
Dept. of Pulmonary Medicine, KMCT Medical College
Former Professor and HOD
Dept. of Pulmonary Medicine, Calicut Medical College
Past President: Indian Association for Bronchology
Institute of Pulmonology
Allergy & Asthma Research
Chevayur INPAAR Junction, CALICUT - 673 017
Mr. Ijas Ahmed - 25y 13/4/2026`;

  it('picks the institute, not a department or college line', () => {
    const r = extractOpTicketFields(ticket, []);
    expect(r.hospitalName).toBe('Institute of Pulmonology Allergy & Asthma Research');
    expect(r.doctorName).toBe('Dr. A.K. Abdul Khader');
    expect(r.date).toBe('2026-04-13');
  });

  it('handles the doctor and institute read on one line', () => {
    const r = extractOpTicketFields(
      'Prof. Dr. A.K. ABDUL KHADER Institute of Pulmonology\nAllergy & Asthma Research',
      [],
    );
    expect(r.hospitalName).toBe('Institute of Pulmonology Allergy & Asthma Research');
  });
});

describe('clinical text', () => {
  it('reads labelled complaint, diagnosis and advice lines', () => {
    const r = extractOpTicketFields(
      `C/O: fever and cough for 3 days
Diagnosis: Acute bronchitis
Advice: steam inhalation, plenty of fluids
Date: 17/11/2026`,
      [],
    );
    expect(r.reason).toBe('fever and cough for 3 days');
    expect(r.diagnosis).toBe('Acute bronchitis');
    expect(r.notes).toBe('steam inhalation, plenty of fluids');
  });

  it('ignores handwriting noise and unlabelled text', () => {
    const r = extractOpTicketFields('Dx: |||~ 1/\nRC Vollido lo 1 mn\nTM Banoia', []);
    expect(r.diagnosis).toBeUndefined();
    expect(r.reason).toBeUndefined();
    expect(r.notes).toBeUndefined();
  });
});
