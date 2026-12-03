import { fitLongSide } from '../../documents/storage';
import { defaultDocType, emptyVisitForm, visitFormSchema } from '../schema';

describe('defaultDocType', () => {
  it('uses op_ticket for the first scan, prescription for the next, then other', () => {
    expect(defaultDocType([])).toBe('op_ticket');
    expect(defaultDocType([{ type: 'op_ticket' }])).toBe('prescription');
    expect(defaultDocType([{ type: 'op_ticket' }, { type: 'prescription' }])).toBe('other');
  });
});

describe('visitFormSchema', () => {
  it('accepts a form with only profile and date', () => {
    expect(visitFormSchema.safeParse(emptyVisitForm('p1')).success).toBe(true);
  });
  it('requires a profile and a valid date', () => {
    expect(visitFormSchema.safeParse(emptyVisitForm('')).success).toBe(false);
    expect(
      visitFormSchema.safeParse({ ...emptyVisitForm('p1'), visitDate: '17/11/2026' }).success,
    ).toBe(false);
  });
});

describe('fitLongSide', () => {
  it('downsizes the long side to the limit, keeping aspect ratio', () => {
    expect(fitLongSide(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 });
    expect(fitLongSide(3000, 4000, 1600)).toEqual({ width: 1200, height: 1600 });
  });
  it('never upscales', () => {
    expect(fitLongSide(800, 600, 1600)).toEqual({ width: 800, height: 600 });
  });
});
