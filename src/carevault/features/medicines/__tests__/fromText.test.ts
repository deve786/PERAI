import { findMedicinesInText } from '../fromText';

describe('findMedicinesInText', () => {
  it('reads Tab. lines with dose and days', () => {
    const [m] = findMedicinesInText('Tab. Paracetamol 500 mg 1-1-1 x 3 days after food');
    expect(m.name).toBe('Paracetamol');
    expect(m.strength).toBe('500 mg');
    expect(m.form).toBe('tablet');
    expect(m.slots).toEqual(['morning', 'afternoon', 'night']);
    expect(m.durationDays).toBe(3);
    expect(m.foodTiming).toBe('after_food');
  });

  it('reads the handwritten short form "T. Name 1-1-1 x 3d"', () => {
    const meds = findMedicinesInText('Adv\n1. T. Pan 520 1-1-1 x 3d');
    expect(meds).toHaveLength(1);
    expect(meds[0].name).toBe('Pan 520');
    expect(meds[0].form).toBe('tablet');
    expect(meds[0].durationDays).toBe(3);
    expect(meds[0].slots).toEqual(['morning', 'afternoon', 'night']);
  });

  it('reads the spaced, hyphenated way it was typed into notes', () => {
    const [m] = findMedicinesInText('T-pan 500 1 - 1 - 1 x 3dy');
    expect(m.name).toBe('Pan 500');
    expect(m.durationDays).toBe(3);
    expect(m.slots).toEqual(['morning', 'afternoon', 'night']);
  });

  it('reads several numbered lines and a syrup', () => {
    const meds = findMedicinesInText(
      'Rx\n1) Cap Omeprazole 20mg BD\n2) Syp Cough Relief 5 ml TDS x 5 days\n3. Tab Cetirizine 10 mg HS',
    );
    expect(meds.map((m) => m.name)).toEqual(['Omeprazole', 'Cough Relief', 'Cetirizine']);
    expect(meds[1].form).toBe('syrup');
    expect(meds[0].slots).toEqual(['morning', 'night']);
    expect(meds[2].slots).toEqual(['night']);
  });

  it('marks as-needed medicines', () => {
    const [m] = findMedicinesInText('Tab Dolo 650 SOS');
    expect(m.isSos).toBe(true);
  });

  it('does not treat a date, a heading or a patient line as a medicine', () => {
    expect(
      findMedicinesInText(
        'Date: 17-12-26\nOP No: 11798\nName: Ijaz Ahmad 26/M\nC/O fever\nAdvice: rest',
      ),
    ).toEqual([]);
  });

  it('ignores plain lines with no form word or dose', () => {
    expect(findMedicinesInText('Headache\nchest clear')).toEqual([]);
  });
});
