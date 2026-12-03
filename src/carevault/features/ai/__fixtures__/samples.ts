import type { ParseResponse } from '@shared/schemas';

/** Anonymised OCR samples (invented people and numbers) with the JSON we expect back. */
export interface Fixture {
  name: string;
  profileName: string;
  profilePhone: string;
  text: string;
  /** Strings that must NOT survive redaction. */
  secrets: string[];
  expected: ParseResponse;
}

const f = <T extends number | string | null>(v: T, c = 0.95) => ({ value: v, confidence: c });
const rx = (
  name: string,
  pattern: string,
  days: number | null,
  food: 'after_food' | 'before_food' | 'any',
  slots: ('morning' | 'afternoon' | 'evening' | 'night')[],
  form: 'tablet' | 'capsule' | 'syrup' = 'tablet',
) => ({
  name,
  strength: null,
  form,
  dose_amount: '1',
  frequency_pattern: pattern,
  slots,
  food_timing: food,
  duration_days: days,
  is_sos: false,
  instructions: null,
  confidence: 0.95,
});

export const FIXTURES: Fixture[] = [
  {
    name: 'OP ticket (Taluk Hospital)',
    profileName: 'Asha Menon',
    profilePhone: '9895011122',
    text: 'GOVT TALUK HOSPITAL OTTAPALAM\nOUT PATIENT TICKET\nOP No: 48213\nDate: 17/11/2026\nName: Asha Menon   Age: 34\nMob: 9895011122\nDepartment: General Medicine\nFee: Rs. 10',
    secrets: ['Asha', 'Menon', '9895011122'],
    expected: {
      doc_type: 'op_ticket',
      confidence: 0.95,
      warnings: [],
      data: {
        hospital_name: f('Govt Taluk Hospital Ottapalam'),
        op_number: f('48213'),
        visit_date: f('2026-11-17'),
        department: f('General Medicine'),
        doctor_name: f(null, 0),
        fee_amount_rupees: f(10),
        patient_age_text: f('34'),
      },
    },
  },
  {
    name: 'OP ticket (private clinic, UHID)',
    profileName: 'Ravi Kumar',
    profilePhone: '9447000333',
    text: 'SREE SKIN & HEALTH CLINIC\nUHID: MH-2231-09\nRegn Date: 05-03-2026\nPatient: RAVI KUMAR\nPhone +91 94470 00333\nDr. Meera Joseph\nDermatology OPD\nAmount: ₹ 300\nAddress: Kunnath House, Palakkad 678001',
    secrets: ['RAVI', 'KUMAR', '94470 00333', 'Kunnath House', '678001'],
    expected: {
      doc_type: 'op_ticket',
      confidence: 0.9,
      warnings: [],
      data: {
        hospital_name: f('Sree Skin & Health Clinic'),
        op_number: f('MH-2231-09'),
        visit_date: f('2026-03-05'),
        department: f('Dermatology'),
        doctor_name: f('Dr. Meera Joseph'),
        fee_amount_rupees: f(300),
        patient_age_text: f(null, 0),
      },
    },
  },
  {
    name: 'Prescription: fever',
    profileName: 'Asha Menon',
    profilePhone: '9895011122',
    text: 'Dr. Suresh Kumar MBBS MD\nPatient: Asha Menon\nDate 17/11/2026\nDx: Viral fever\nTab Dolo 650  1-0-1 x 5 days (after food)\nTab Cetirizine 10mg 0-0-1 x 5 days\nReview after 1 week',
    secrets: ['Asha', 'Menon'],
    expected: {
      doc_type: 'prescription',
      confidence: 0.92,
      warnings: [],
      data: {
        doctor_name: 'Dr. Suresh Kumar',
        hospital_name: null,
        date: '2026-11-17',
        diagnosis: 'Viral fever',
        medicines: [
          rx('Dolo 650', '1-0-1', 5, 'after_food', ['morning', 'night']),
          rx('Cetirizine 10mg', '0-0-1', 5, 'any', ['night']),
        ],
        follow_up: { after_days: 7, date: '2026-11-24', text_as_written: 'Review after 1 week' },
        tests_advised: [],
        advice_text: null,
      },
    },
  },
  {
    name: 'Prescription: BD/TDS shorthand',
    profileName: 'Ravi Kumar',
    profilePhone: '9447000333',
    text: 'Dr A K Nair\nName: Ravi Kumar 52y\nCap Amoxil 500 TDS x 5/7\nTab Pan 40 OD AC\nSyp Ascoril LS 5ml BD SOS\nF/U 2/52',
    secrets: ['Ravi', 'Kumar'],
    expected: {
      doc_type: 'prescription',
      confidence: 0.9,
      warnings: [],
      data: {
        doctor_name: 'Dr. A K Nair',
        hospital_name: null,
        date: null,
        diagnosis: null,
        medicines: [
          rx('Amoxil 500', 'TDS', 5, 'any', ['morning', 'afternoon', 'night'], 'capsule'),
          rx('Pan 40', 'OD', null, 'before_food', ['morning']),
        ],
        follow_up: { after_days: 14, date: null, text_as_written: 'F/U 2/52' },
        tests_advised: [],
        advice_text: null,
      },
    },
  },
  {
    name: 'Prescription: diabetes review with tests',
    profileName: 'Lakshmi Devi',
    profilePhone: '9846123456',
    text: 'Dr. Anitha K, Diabetologist\nMrs Lakshmi Devi\nTab Glycomet GP 1  1-0-1 after food\nTab Telma 40  1-0-0\nTests: HbA1c, FBS, Lipid profile\nReview 1/12',
    secrets: ['Lakshmi', 'Devi'],
    expected: {
      doc_type: 'prescription',
      confidence: 0.9,
      warnings: [],
      data: {
        doctor_name: 'Dr. Anitha K',
        hospital_name: null,
        date: null,
        diagnosis: null,
        medicines: [
          rx('Glycomet GP 1', '1-0-1', null, 'after_food', ['morning', 'night']),
          rx('Telma 40', '1-0-0', null, 'any', ['morning']),
        ],
        follow_up: { after_days: 30, date: null, text_as_written: 'Review 1/12' },
        tests_advised: ['HbA1c', 'FBS', 'Lipid profile'],
        advice_text: null,
      },
    },
  },
  {
    name: 'Lab report: HbA1c and lipids',
    profileName: 'Lakshmi Devi',
    profilePhone: '9846123456',
    text: 'CITY DIAGNOSTICS\nPatient: Lakshmi Devi  Mob 9846123456\nReport date: 10/11/2026\nHbA1c 7.2 % (4.0 - 5.6)\nTotal Cholesterol 214 mg/dL (< 200)\nHDL 48 mg/dL (> 40)',
    secrets: ['Lakshmi', 'Devi', '9846123456'],
    expected: {
      doc_type: 'lab_report',
      confidence: 0.93,
      warnings: [],
      data: {
        lab_name: 'City Diagnostics',
        report_date: '2026-11-10',
        tests: [
          {
            test_name: 'HbA1c',
            value: 7.2,
            unit: '%',
            ref_range_text: '4.0 - 5.6',
            ref_low: 4,
            ref_high: 5.6,
            flag: 'high',
            confidence: 0.95,
          },
          {
            test_name: 'Total Cholesterol',
            value: 214,
            unit: 'mg/dL',
            ref_range_text: '< 200',
            ref_low: null,
            ref_high: 200,
            flag: 'high',
            confidence: 0.95,
          },
          {
            test_name: 'HDL',
            value: 48,
            unit: 'mg/dL',
            ref_range_text: '> 40',
            ref_low: 40,
            ref_high: null,
            flag: 'normal',
            confidence: 0.95,
          },
        ],
      },
    },
  },
  {
    name: 'Lab report: CBC with email',
    profileName: 'Ravi Kumar',
    profilePhone: '9447000333',
    text: 'LIFELINE LABS\nravi.kumar@example.com\nName RAVI KUMAR\nDate 02/11/2026\nHemoglobin 11.2 g/dL 13 - 17\nWBC 7800 cells/µL 4000 - 11000\nPlatelets 2.1 lakh/µL 1.5 - 4.5',
    secrets: ['RAVI', 'KUMAR', 'ravi.kumar@example.com'],
    expected: {
      doc_type: 'lab_report',
      confidence: 0.9,
      warnings: [],
      data: {
        lab_name: 'Lifeline Labs',
        report_date: '2026-11-02',
        tests: [
          {
            test_name: 'Hemoglobin',
            value: 11.2,
            unit: 'g/dL',
            ref_range_text: '13 - 17',
            ref_low: 13,
            ref_high: 17,
            flag: 'low',
            confidence: 0.9,
          },
          {
            test_name: 'WBC',
            value: 7800,
            unit: 'cells/µL',
            ref_range_text: '4000 - 11000',
            ref_low: 4000,
            ref_high: 11000,
            flag: 'normal',
            confidence: 0.9,
          },
          {
            test_name: 'Platelets',
            value: 2.1,
            unit: 'lakh/µL',
            ref_range_text: '1.5 - 4.5',
            ref_low: 1.5,
            ref_high: 4.5,
            flag: 'normal',
            confidence: 0.9,
          },
        ],
      },
    },
  },
  {
    name: 'Bill: consultation and lab',
    profileName: 'Asha Menon',
    profilePhone: '9895011122',
    text: 'SUNRISE HOSPITAL\nBill No: B-2209\nDate: 17/11/2026\nPatient: ASHA MENON  UID 1234 5678 9012\nConsultation 300\nCBC 250\nTotal 550',
    secrets: ['ASHA', 'MENON', '1234 5678 9012'],
    expected: {
      doc_type: 'bill',
      confidence: 0.92,
      warnings: [],
      data: {
        hospital_name: 'Sunrise Hospital',
        bill_date: '2026-11-17',
        bill_number: 'B-2209',
        items: [
          { description: 'Consultation', category: 'consultation', amount_rupees: 300 },
          { description: 'CBC', category: 'lab', amount_rupees: 250 },
        ],
        total_rupees: 550,
      },
    },
  },
  {
    name: 'Bill: pharmacy',
    profileName: 'Ravi Kumar',
    profilePhone: '9447000333',
    text: 'MEDPLUS PHARMACY\nBill 7781   17-11-2026\nRavi Kumar\nDolo 650 x10   32.50\nPan 40 x10    145.00\nTotal Rs 177.50\nCall 0491-2556677 or 9447000333',
    secrets: ['Ravi', 'Kumar', '9447000333'],
    expected: {
      doc_type: 'bill',
      confidence: 0.9,
      warnings: [],
      data: {
        hospital_name: 'Medplus Pharmacy',
        bill_date: '2026-11-17',
        bill_number: '7781',
        items: [
          { description: 'Dolo 650 x10', category: 'medicine', amount_rupees: 32.5 },
          { description: 'Pan 40 x10', category: 'medicine', amount_rupees: 145 },
        ],
        total_rupees: 177.5,
      },
    },
  },
  {
    name: 'Unrecognisable page',
    profileName: 'Asha Menon',
    profilePhone: '9895011122',
    text: '||| ~~ 1/ lo 1 mn\nasha menon\nxx',
    secrets: ['asha', 'menon'],
    expected: {
      doc_type: 'unknown',
      confidence: 0.1,
      warnings: ['Text is not readable'],
      data: {},
    },
  },
];
