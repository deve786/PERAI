import { redactForAI } from '../redact';

const me = { name: 'Ijas Ahmed' };

describe('redactForAI', () => {
  it('removes the full name', () => {
    expect(redactForAI('Patient: Ijas Ahmed, 25y', me)).not.toMatch(/Ijas|Ahmed/);
  });

  it('removes each part of the name, any case', () => {
    const out = redactForAI('Mr. IJAS seen today. Ahmed advised rest.', me);
    expect(out).not.toMatch(/ijas|ahmed/i);
    expect(out).toContain('[PATIENT]');
  });

  it('does not remove words that merely contain a name part', () => {
    expect(redactForAI('Ijasmine tablets', { name: 'Ijas' })).toContain('Ijasmine');
  });

  it('keeps doctor and hospital names', () => {
    const out = redactForAI('Dr. A.K. Abdul Khader\nTaluk Hospital Ottapalam', me);
    expect(out).toContain('Dr. A.K. Abdul Khader');
    expect(out).toContain('Taluk Hospital Ottapalam');
  });

  it.each([
    ['Ph: 9447034885'],
    ['Mob: +91 94470 34885'],
    ['Phone 91-9447034885'],
    ['Call 094470 34885'],
    ['9447034885'],
  ])('removes the mobile number in "%s"', (line) => {
    const out = redactForAI(line, me);
    expect(out).not.toMatch(/\d{5}/);
    expect(out).toContain('[PHONE]');
  });

  it("removes the profile's own phone in odd formatting", () => {
    const out = redactForAI('Contact 98 95 11 22 33', { name: 'A B', phone: '9895112233' });
    expect(out).toContain('[PHONE]');
  });

  it('removes e-mail addresses', () => {
    const out = redactForAI('mail drakabdulkhader@gmail.com now', me);
    expect(out).not.toContain('@');
    expect(out).toContain('[EMAIL]');
  });

  it.each([['1234 5678 9012'], ['123456789012'], ['1234-5678-9012']])(
    'removes Aadhaar-like number "%s"',
    (n) => {
      const out = redactForAI(`UID ${n}`, me);
      expect(out).not.toMatch(/\d{4}/);
      expect(out).toContain('[ID]');
    },
  );

  it.each([['12-3456-7890-1234'], ['12345678901234']])('removes ABHA-like number "%s"', (n) => {
    const out = redactForAI(`ABHA ${n}`, me);
    expect(out).not.toMatch(/\d{4}/);
    expect(out).toContain('[ID]');
  });

  it('removes address lines with a PIN code', () => {
    const out = redactForAI('Chevayur INPAAR Junction, CALICUT - 673 017\nOP No 4521', me);
    expect(out).not.toMatch(/673/);
    expect(out).toContain('[ADDRESS]');
    expect(out).toContain('OP No 4521');
  });

  it('removes an "Address:" line', () => {
    expect(redactForAI('Address: Kunnath House, Ottapalam', me)).toBe('[ADDRESS]');
  });

  it('leaves OP numbers, dates, doses and fees alone', () => {
    const text = 'OP No: 48213\nDate: 17/11/2026\nTab Dolo 650 1-0-1 x 5 days\nFee Rs. 300';
    expect(redactForAI(text, me)).toBe(text);
  });

  it('leaves a 6-digit OP number that is not on an address line', () => {
    expect(redactForAI('OP No 123456', me)).toBe('OP No 123456');
  });

  it('handles empty text', () => {
    expect(redactForAI('', me)).toBe('');
  });
});
