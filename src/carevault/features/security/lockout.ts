import * as SecureStore from 'expo-secure-store';

const KEY = 'mhl.lockout.v1';
export const MAX_ATTEMPTS = 5;
export const COOLDOWN_MS = 30_000;

export interface LockoutState {
  fails: number;
  /** epoch ms until which PIN entry is blocked; 0 when not cooling down */
  until: number;
}

/** Pure transition after a wrong PIN: 5th consecutive failure starts a 30 s cooldown. */
export function registerFailure(state: LockoutState, now: number): LockoutState {
  const fails = state.fails + 1;
  return fails >= MAX_ATTEMPTS ? { fails: 0, until: now + COOLDOWN_MS } : { fails, until: 0 };
}

export const cooldownRemainingMs = (state: LockoutState, now: number): number =>
  Math.max(0, state.until - now);

export async function loadLockout(): Promise<LockoutState> {
  const raw = await SecureStore.getItemAsync(KEY);
  return raw ? (JSON.parse(raw) as LockoutState) : { fails: 0, until: 0 };
}

export async function saveLockout(state: LockoutState): Promise<void> {
  await SecureStore.setItemAsync(KEY, JSON.stringify(state));
}
