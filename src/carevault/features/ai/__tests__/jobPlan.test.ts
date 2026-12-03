import {
  AUTO_READ_TYPES,
  friendlyError,
  afterFailure,
  backoffMs,
  chipFor,
  hintFor,
  isDue,
  MAX_ATTEMPTS,
} from '../jobPlan';

describe('job planning', () => {
  it('backs off 30 s then 2 min', () => {
    expect(backoffMs(1)).toBe(30_000);
    expect(backoffMs(2)).toBe(120_000);
  });

  it('is due immediately when new, and after the backoff when retrying', () => {
    const t0 = new Date('2026-11-18T10:00:00Z');
    const job = (attempts: number) => ({
      status: 'pending',
      attempts,
      updatedAt: t0.toISOString(),
    });
    expect(isDue(job(0), t0.getTime())).toBe(true);
    expect(isDue(job(1), t0.getTime() + 10_000)).toBe(false);
    expect(isDue(job(1), t0.getTime() + 30_000)).toBe(true);
    expect(isDue({ ...job(0), status: 'processing' }, t0.getTime())).toBe(false);
  });

  it('retries up to 3 attempts, then fails; non-retryable errors fail at once', () => {
    expect(afterFailure(1, true)).toBe('pending');
    expect(afterFailure(MAX_ATTEMPTS - 1, true)).toBe('pending');
    expect(afterFailure(MAX_ATTEMPTS, true)).toBe('failed');
    expect(afterFailure(1, false)).toBe('failed');
  });

  it('does not auto-read OP tickets (the phone already extracts their fields)', () => {
    expect(AUTO_READ_TYPES).toEqual(['prescription', 'lab_report', 'bill']);
    expect(hintFor('op_ticket')).toBe('op_ticket'); // manual reads still get the hint
  });

  it('maps document types to hints', () => {
    expect(hintFor('prescription')).toBe('prescription');
    expect(hintFor('scan_report')).toBe('unknown');
  });

  it('chooses the status chip', () => {
    expect(chipFor(undefined, false, true)).toBeNull();
    expect(chipFor({ status: 'pending' }, false, true)).toBe('reading');
    expect(chipFor({ status: 'processing' }, false, true)).toBe('reading');
    expect(chipFor({ status: 'pending' }, false, false)).toBe('offline');
    expect(chipFor({ status: 'done' }, false, true)).toBe('ready');
    expect(chipFor({ status: 'done' }, true, true)).toBeNull();
    expect(chipFor({ status: 'failed' }, false, true)).toBe('failed');
    expect(chipFor({ status: 'cancelled' }, false, true)).toBeNull();
  });
});

describe('friendlyError', () => {
  it.each([
    ['server: anthropic claude-haiku-5-5 401 authentication_error', 'rejected the key'],
    ['server: gemini gemini-2.5-pro 404 NOT_FOUND', 'does not know this model'],
    ['server: gemini gemini-2.5-pro 429 RESOURCE_EXHAUSTED', 'busy or out of quota'],
    ['server: anthropic x 400 invalid_request_error', 'rejected the request'],
    ['no_text', 'no readable text'],
    ['daily_limit', '50 reads'],
    ['provider_unavailable', 'not set up'],
    ['something odd', 'could not complete'],
  ])('explains "%s"', (raw, text) => {
    expect(friendlyError(raw)).toContain(text);
  });
});
