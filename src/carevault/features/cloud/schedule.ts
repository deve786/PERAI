export interface RunInputs {
  enabled: boolean;
  dirty: boolean;
  running: boolean;
  online: boolean;
  /** Connected over Wi-Fi (or ethernet). */
  onWifi: boolean;
  wifiOnly: boolean;
  /** ms since the last attempt started (Infinity if never). */
  sinceLastAttemptMs: number;
  minGapMs: number;
}

/** Decides whether to back up right now. Pure (tested). */
export function shouldRunNow(i: RunInputs): { run: boolean; reason: string } {
  if (!i.enabled) return { run: false, reason: 'off' };
  if (i.running) return { run: false, reason: 'already running' };
  if (!i.dirty) return { run: false, reason: 'nothing changed' };
  if (!i.online) return { run: false, reason: 'offline' };
  if (i.wifiOnly && !i.onWifi) return { run: false, reason: 'waiting for Wi-Fi' };
  if (i.sinceLastAttemptMs < i.minGapMs) return { run: false, reason: 'too soon' };
  return { run: true, reason: 'ok' };
}

/** Wait this long after the last change before backing up (so a burst of edits is one backup). */
export const DEBOUNCE_MS = 60_000;
export const MIN_GAP_MS = 2 * 60_000;
