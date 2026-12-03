import { shouldRunNow, type RunInputs } from '../schedule';

const base: RunInputs = {
  enabled: true,
  dirty: true,
  running: false,
  online: true,
  onWifi: true,
  wifiOnly: true,
  sinceLastAttemptMs: Infinity,
  minGapMs: 120_000,
};

describe('shouldRunNow', () => {
  it('runs when on, changed, online and on Wi-Fi', () => {
    expect(shouldRunNow(base)).toEqual({ run: true, reason: 'ok' });
  });
  it.each([
    ['off', { enabled: false }],
    ['already running', { running: true }],
    ['nothing changed', { dirty: false }],
    ['offline', { online: false }],
    ['waiting for Wi-Fi', { onWifi: false }],
    ['too soon', { sinceLastAttemptMs: 30_000 }],
  ])('does not run: %s', (reason, over) => {
    expect(shouldRunNow({ ...base, ...over })).toEqual({ run: false, reason });
  });
  it('uses mobile data when Wi-Fi-only is off', () => {
    expect(shouldRunNow({ ...base, onWifi: false, wifiOnly: false }).run).toBe(true);
  });
});
