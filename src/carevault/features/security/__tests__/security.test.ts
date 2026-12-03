import {
  COOLDOWN_MS,
  cooldownRemainingMs,
  MAX_ATTEMPTS,
  registerFailure,
  type LockoutState,
} from '../lockout';
import { derivePinHash, safeEqual } from '../pin';

describe('PIN hashing', () => {
  const salt = '00112233445566778899aabbccddeeff';

  it('is deterministic for the same pin + salt and never contains the pin', () => {
    const a = derivePinHash('1234', salt, 1000);
    expect(a).toBe(derivePinHash('1234', salt, 1000));
    expect(a).toHaveLength(64);
    expect(a).not.toContain('1234');
  });

  it('differs for another pin or another salt', () => {
    const base = derivePinHash('1234', salt, 1000);
    expect(derivePinHash('1235', salt, 1000)).not.toBe(base);
    expect(derivePinHash('1234', 'ff'.repeat(16), 1000)).not.toBe(base);
  });

  it('compares digests safely', () => {
    expect(safeEqual('abcd', 'abcd')).toBe(true);
    expect(safeEqual('abcd', 'abce')).toBe(false);
    expect(safeEqual('abc', 'abcd')).toBe(false);
  });
});

describe('lockout', () => {
  it('counts failures and starts a 30 s cooldown on the 5th', () => {
    let state: LockoutState = { fails: 0, until: 0 };
    for (let i = 1; i < MAX_ATTEMPTS; i++) {
      state = registerFailure(state, 1000);
      expect(state).toEqual({ fails: i, until: 0 });
    }
    state = registerFailure(state, 1000);
    expect(state).toEqual({ fails: 0, until: 1000 + COOLDOWN_MS });
  });

  it('reports remaining cooldown and never goes negative', () => {
    const state = { fails: 0, until: 31_000 };
    expect(cooldownRemainingMs(state, 1000)).toBe(30_000);
    expect(cooldownRemainingMs(state, 40_000)).toBe(0);
  });
});
