/** The shortest and longest wait you can set between Telegram checks, in minutes. */
export const MIN_SYNC_MINUTES = 1;
export const MAX_SYNC_MINUTES = 1440;
/** Android will not run background work more often than this. */
export const BACKGROUND_MIN_MINUTES = 15;

/** What you typed into the "every … minutes" box: a whole number in range, or null when it is not usable. */
export function parseIntervalMinutes(text: string): number | null {
  const t = text.trim();
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return n >= MIN_SYNC_MINUTES && n <= MAX_SYNC_MINUTES ? n : null;
}

/**
 * How often the phone is asked to check while the app is closed. Android's
 * floor is 15 minutes, so a shorter setting still means every 15 there; Off
 * (0) switches background checking off too.
 */
export function backgroundMinutes(setting: number): number | null {
  if (!Number.isFinite(setting) || setting <= 0) return null;
  return Math.max(BACKGROUND_MIN_MINUTES, Math.round(setting));
}

/** "5 minutes", "1 hour", "1 hour 30 minutes" — an interval as a person says it. */
export function intervalLabel(minutes: number): string {
  if (minutes <= 0) return 'Off';
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'}`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const hours = `${h} hour${h === 1 ? '' : 's'}`;
  return m === 0 ? hours : `${hours} ${m} minute${m === 1 ? '' : 's'}`;
}
