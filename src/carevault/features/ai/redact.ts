/** What the app removes from OCR text before it can leave the phone (only when AI is on). */
export interface RedactProfile {
  name: string;
  phone?: string | null;
}

const TITLES = new Set([
  'mr',
  'mrs',
  'ms',
  'miss',
  'master',
  'baby',
  'dr',
  'shri',
  'smt',
  'late',
  'kumari',
]);

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Name parts worth hiding: the full name and every word of 3+ letters. */
function nameParts(name: string): string[] {
  const words = name
    .split(/[\s.]+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 3 && !TITLES.has(w.toLowerCase()));
  const full = name.trim().replace(/\s+/g, ' ');
  return [...new Set([full, ...words].filter((p) => p.length >= 3))].sort(
    (a, b) => b.length - a.length,
  );
}

const ADDRESS_WORDS =
  /\b(?:address|addr|house|h\.?\s?no|p\.?o\.?|post|road|rd|street|st\.|nagar|colony|village|lane|junction|near|opp|flat|apartment|building|kerala|district|dist)\b/i;
const PIN = /(?<!\d)[1-9]\d{2}\s?\d{3}(?!\d)/;

/**
 * Replaces private details with placeholders: patient name → [PATIENT], phone numbers → [PHONE],
 * e-mails → [EMAIL], Aadhaar-like (12 digits) and ABHA-like (14 digits) numbers → [ID],
 * lines that look like an address (PIN code, or an address label/word with a PIN) → [ADDRESS].
 * Pure function; applied on the phone before anything is sent.
 */
export function redactForAI(text: string, profile: RedactProfile): string {
  let out = text;

  // e-mail
  out = out.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[EMAIL]');

  // ABHA (14 digits, often 2-4-4-4) and Aadhaar (12 digits, often 4-4-4)
  out = out.replace(/(?<!\d)\d{2}[-\s]?\d{4}[-\s]?\d{4}[-\s]?\d{4}(?!\d)/g, '[ID]');
  out = out.replace(/(?<!\d)\d{4}[-\s]?\d{4}[-\s]?\d{4}(?!\d)/g, '[ID]');

  // Indian mobile numbers: optional +91 / 0, then 10 digits starting 6-9 (spaces/hyphens allowed)
  out = out.replace(/(?<![\d])(?:\+?91[\s-]?|0)?[6-9]\d{4}[\s-]?\d{5}(?![\d])/g, '[PHONE]');
  if (profile.phone) {
    const digits = profile.phone.replace(/\D/g, '').slice(-10);
    if (digits.length === 10) {
      out = out.replace(new RegExp(digits.split('').join('[\\s-]?'), 'g'), '[PHONE]');
    }
  }

  // Address lines: a PIN code on a line that also reads like an address, or an "Address:" label.
  out = out
    .split('\n')
    .map((line) => {
      const hasPin = PIN.test(line);
      if (/\b(?:address|addr)\b\s*[:\-]/i.test(line)) return '[ADDRESS]';
      if (hasPin && ADDRESS_WORDS.test(line)) return '[ADDRESS]';
      if (hasPin && /,/.test(line)) return '[ADDRESS]';
      return line;
    })
    .join('\n');

  // Patient name (and its parts), whole words, any case
  for (const part of nameParts(profile.name)) {
    out = out.replace(
      new RegExp(`(?<![A-Za-z])${escapeRe(part).replace(/\\\\s\\+/g, '\\\\s+')}(?![A-Za-z])`, 'gi'),
      '[PATIENT]',
    );
  }
  out = out.replace(/(?:\[PATIENT\][\s.,]*){2,}/g, '[PATIENT] ');

  return out;
}
