import { billForm, billMismatch, countChanges, opForm, prescriptionForm } from '../reviewModel';

describe('review models', () => {
  it('builds a prescription form with a suggested follow-up', () => {
    const f = prescriptionForm(
      {
        doctor_name: 'Dr. X',
        hospital_name: null,
        date: null,
        diagnosis: 'Fever',
        medicines: [
          {
            name: 'Tab Dolo 650',
            strength: null,
            form: null,
            dose_amount: null,
            frequency_pattern: '1-0-1',
            slots: [],
            food_timing: null,
            duration_days: 5,
            is_sos: false,
            instructions: null,
            confidence: 0.9,
          },
        ],
        follow_up: { after_days: 14, date: null, text_as_written: 'review after 2 weeks' },
        tests_advised: ['CBC'],
        advice_text: null,
      },
      '2026-11-18',
    );
    expect(f.medicines[0].slots).toEqual(['morning', 'night']);
    expect(f.followUp?.date).toBe('2026-12-02');
    expect(f.followUpDecision).toBe('accept');
  });

  it('keeps low confidence for missing OP fields', () => {
    const f = opForm({
      hospital_name: { value: 'A Hospital', confidence: 0.9 },
      op_number: { value: null, confidence: 0.9 },
      visit_date: { value: '2026-11-18', confidence: 0.5 },
      department: { value: null, confidence: 0 },
      doctor_name: { value: null, confidence: 0 },
      fee_amount_rupees: { value: 300, confidence: 0.8 },
      patient_age_text: { value: null, confidence: 0 },
    });
    expect(f.opNumber).toEqual({ value: '', confidence: 0 });
    expect(f.fee.value).toBe('300');
    expect(f.visitDate.confidence).toBe(0.5);
  });

  it('flags a bill whose items do not match the total', () => {
    const f = billForm({
      hospital_name: null,
      bill_date: null,
      bill_number: null,
      total_rupees: 500,
      items: [
        { description: 'Consult', category: 'consultation', amount_rupees: 300 },
        { description: 'Lab', category: 'lab', amount_rupees: 150 },
      ],
    });
    expect(billMismatch(f)).toContain('450');
    expect(billMismatch({ ...f, total: '450.5' })).toBeNull();
    expect(billMismatch({ ...f, items: [] })).toBeNull();
  });
});

describe('countChanges', () => {
  it('counts changed fields and ignores keys', () => {
    expect(countChanges({ a: 1, b: 'x', key: 'k1' }, { a: 1, b: 'y', key: 'k2' })).toBe(1);
    expect(countChanges([{ a: 1 }, { a: 2 }], [{ a: 1 }, { a: 3 }, { a: 4 }])).toBe(2);
    expect(countChanges({ a: 1 }, { a: 1 })).toBe(0);
  });
});
