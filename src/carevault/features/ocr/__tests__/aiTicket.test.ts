jest.mock('expo-image-manipulator', () => ({ ImageManipulator: {}, SaveFormat: {} }));
jest.mock('expo-file-system', () => ({ File: class {} }));
jest.mock('@/ai/client', () => ({
  EXTRACT_MODEL: 'm',
  getClient: jest.fn(),
  hasApiKey: () => true,
}));

import { parseAiTicket, promptWithReason } from '../aiTicket';

describe('parseAiTicket', () => {
  it('maps a full answer to form fields', () => {
    const { fields, transcript } = parseAiTicket(
      JSON.stringify({
        transcript: 'line one\nline two',
        opNumber: 'E 11798',
        date: '2026-12-17',
        hospital: 'City Clinic',
        doctor: 'Anitha',
        department: null,
        complaint: 'fever, headache',
        diagnosis: 'none',
        advice: 'T. Pan 520 1-1-1 x 3 days',
        feeRupees: 50,
      }),
    );
    expect(fields).toEqual({
      opNumber: 'E 11798',
      date: '2026-12-17',
      hospitalName: 'City Clinic',
      doctorName: 'Dr. Anitha',
      reason: 'fever, headache',
      notes: 'T. Pan 520 1-1-1 x 3 days',
      feePaise: 5000,
    });
    expect(transcript).toContain('line two');
  });

  it('turns the medicines it read into drafts to check', () => {
    const { fields } = parseAiTicket(
      JSON.stringify({
        medicines: [
          { name: 'Pan 40', strength: null, frequency: '1-1-1', days: 3, instructions: null },
          { name: '', frequency: 'BD' },
        ],
      }),
    );
    expect(fields.medicines).toHaveLength(1);
    expect(fields.medicines?.[0]).toMatchObject({
      name: 'Pan 40',
      durationDays: 3,
      slots: ['morning', 'afternoon', 'night'],
    });
  });

  it('tolerates fences, nulls and bad dates', () => {
    const { fields } = parseAiTicket(
      '```json\n{"opNumber":null,"date":"17/12/26","doctor":"Dr. X"}\n```',
    );
    expect(fields).toEqual({ doctorName: 'Dr. X' });
  });

  it('returns nothing for text that is not JSON', () => {
    expect(parseAiTicket('sorry').fields).toEqual({});
  });
});

describe('parseAiTicket: form and suggestions', () => {
  it('sets Tablet from the form the AI read, and keeps suggestions apart from the paper', () => {
    const { fields, suggestions } = parseAiTicket(
      JSON.stringify({
        medicines: [
          { name: 'pan', frequency: '1-1-1', days: 3, form: 'tablet', usualUse: 'acidity' },
        ],
        suggestions: [
          { name: 'paracetamol', why: 'fever and headache' },
          { name: 'Pan', why: 'duplicate of the written one' },
        ],
      }),
    );
    expect(fields.medicines?.[0]).toMatchObject({ name: 'Pan', form: 'tablet' });
    expect(fields.medicines?.[0].hint).toContain('acidity');
    expect(suggestions).toEqual([{ name: 'paracetamol', why: 'fever and headache' }]);
  });
});

describe('promptWithReason', () => {
  it('adds the reason as context only for unclear words', () => {
    const p = promptWithReason('Fever , Headache');
    expect(p).toContain('"Fever , Headache"');
    expect(p).toContain('Never add a medicine that is not written');
  });
  it('is unchanged without a reason', () => {
    expect(promptWithReason('  ')).not.toContain('Context:');
  });
});
