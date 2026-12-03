import { checkDraft, draftFromPrescription, emptyDraft, patternForSlots } from '../model';

const base = {
  strength: null,
  form: null,
  dose_amount: null,
  frequency_pattern: null,
  slots: [],
  food_timing: null,
  duration_days: null,
  is_sos: false,
  instructions: null,
  confidence: 0.9,
};

describe('draftFromPrescription', () => {
  it('fills slots, duration and food from shorthand the AI left in the text', () => {
    const d = draftFromPrescription({
      ...base,
      name: 'Tab. Dolo 650',
      frequency_pattern: '1-0-1',
      instructions: 'x 5 days after food',
    });
    expect(d.name).toBe('Dolo 650');
    expect(d.form).toBe('tablet');
    expect(d.slots).toEqual(['morning', 'night']);
    expect(d.durationDays).toBe(5);
    expect(d.foodTiming).toBe('after_food');
    expect(d.genericName).toBe('Paracetamol');
    expect(d.strength).toBe('650 mg');
  });

  it('keeps AI-provided values over guesses', () => {
    const d = draftFromPrescription({
      ...base,
      name: 'Pan 40',
      slots: ['morning'],
      duration_days: 10,
      food_timing: 'before_food',
      strength: '40 mg',
      form: 'tablet',
    });
    expect(d.slots).toEqual(['morning']);
    expect(d.durationDays).toBe(10);
    expect(d.foodTiming).toBe('before_food');
  });

  it('treats SOS as no slots', () => {
    const d = draftFromPrescription({ ...base, name: 'Crocin', frequency_pattern: 'SOS' });
    expect(d.isSos).toBe(true);
    expect(d.slots).toEqual([]);
  });

  it('leaves unknown brands without a generic name', () => {
    expect(draftFromPrescription({ ...base, name: 'Zzzmed' }).genericName).toBe('');
  });
});

describe('checkDraft', () => {
  it('requires a name and a time (unless SOS)', () => {
    expect(checkDraft({ ...emptyDraft(), name: '', slots: [] }).errors).toHaveLength(2);
    expect(
      checkDraft({ ...emptyDraft(), name: 'Dolo 650', isSos: true, slots: [] }).errors,
    ).toEqual([]);
  });

  it('warns on names outside the catalog and on low confidence', () => {
    const w = checkDraft({ ...emptyDraft(), name: 'Zzzmed', confidence: 0.4 }).warnings;
    expect(w).toHaveLength(2);
    expect(checkDraft({ ...emptyDraft(), name: 'Dolo 650' }).warnings).toEqual([]);
  });
});

describe('patternForSlots', () => {
  it.each([
    [['morning', 'night'], '1-0-1'],
    [['morning', 'afternoon', 'night'], '1-1-1'],
    [['night'], '0-0-1'],
    [['morning', 'afternoon', 'evening', 'night'], '1-1-1-1'],
    [[], ''],
  ])('%j → %s', (slots, p) => expect(patternForSlots(slots)).toBe(p));
});
