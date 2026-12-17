jest.mock('expo-image-manipulator', () => ({ ImageManipulator: {}, SaveFormat: {} }));
jest.mock('expo-file-system', () => ({ File: class {} }));
jest.mock('@/ai/client', () => ({
  EXTRACT_MODEL: 'm',
  getClient: jest.fn(),
  hasApiKey: () => true,
}));

import { parseAiTicket } from '../aiTicket';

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
