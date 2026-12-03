import { parseResponseSchema } from '@shared/schemas';

import { FIXTURES } from '../__fixtures__/samples';
import { redactForAI } from '../redact';
import { detectFollowUp } from '../../visits/followUp';
import { parseDuration, parseFrequency } from '../../medicines/shorthand';
import { extractOpTicketFields } from '../../ocr/extractOpTicketFields';

describe.each(FIXTURES)('fixture: $name', (fx) => {
  it('has expected JSON that matches the shared schema', () => {
    expect(parseResponseSchema.safeParse(fx.expected).success).toBe(true);
  });

  it('is redacted: no name, phone, e-mail, ID or address survives', () => {
    const out = redactForAI(fx.text, { name: fx.profileName, phone: fx.profilePhone });
    for (const secret of fx.secrets) {
      expect(out.toLowerCase()).not.toContain(secret.toLowerCase());
    }
  });
});

describe('offline fallbacks agree with the fixtures', () => {
  it('the regex extractor still reads the OP ticket fields (AI off)', () => {
    const r = extractOpTicketFields(FIXTURES[0].text, []);
    expect(r).toMatchObject({
      opNumber: '48213',
      date: '2026-11-17',
      department: 'General Medicine',
    });
  });

  it('shorthand rules reproduce the prescription frequencies and durations', () => {
    expect(parseFrequency('Tab Dolo 650  1-0-1 x 5 days (after food)').slots).toEqual([
      'morning',
      'night',
    ]);
    expect(parseDuration('Cap Amoxil 500 TDS x 5/7')).toBe(5);
  });

  it('the follow-up detector reads the phrases in the prescriptions', () => {
    expect(detectFollowUp('Review after 1 week', '2026-11-17')?.afterDays).toBe(7);
    expect(detectFollowUp('F/U 2/52', '2026-11-17')?.afterDays).toBe(14);
    expect(detectFollowUp('Review 1/12', '2026-11-17')?.afterDays).toBe(30);
  });
});
