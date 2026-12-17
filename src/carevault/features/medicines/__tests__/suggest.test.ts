import { emptyDraft } from '../model';
import { draftForSuggestion, scheduleFromPaper, typicalFor } from '../suggest';

const written = {
  ...emptyDraft(),
  name: 'Pan 40',
  slots: ['morning', 'afternoon', 'night'],
  frequencyPattern: '1-1-1',
  durationDays: 3,
  foodTiming: 'after_food' as const,
};

describe('suggested medicines', () => {
  it('uses the commonest strength of the generic', () => {
    expect(typicalFor('Paracetamol')?.strength).toBe('500 mg');
    expect(typicalFor('not a medicine')).toBeNull();
  });

  it('copies the schedule from the paper, and is flagged to be checked', () => {
    const d = draftForSuggestion({ name: 'paracetamol' }, scheduleFromPaper([written]));
    expect(d).toMatchObject({
      name: 'Paracetamol',
      strength: '500 mg',
      form: 'tablet',
      slots: ['morning', 'afternoon', 'night'],
      frequencyPattern: '1-1-1',
      durationDays: 3,
      foodTiming: 'after_food',
      suggested: true,
    });
    expect(d.hint).toContain('Pan 40');
  });

  it('leaves the times empty when the paper gives none', () => {
    const d = draftForSuggestion({ name: 'paracetamol' }, null);
    expect(d.slots).toEqual([]);
  });

  it('does not take the schedule from another suggestion or an as-needed medicine', () => {
    expect(
      scheduleFromPaper([
        { ...written, suggested: true },
        { ...written, isSos: true },
      ]),
    ).toBeNull();
  });
});
