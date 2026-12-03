import type { Db } from '@cv/db/client';

import { getSetting, setSetting } from '../settings/queries';

/** Normalised key for a general term ("HbA1c", "hba1c " → "hba1c"). */
export const explainCacheKey = (term: string): string =>
  term
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const MAX_ENTRIES = 100;

async function read(db: Db): Promise<Record<string, { text: string; at: string }>> {
  try {
    return JSON.parse(await getSetting(db, 'explain_cache')) as Record<
      string,
      { text: string; at: string }
    >;
  } catch {
    return {};
  }
}

/** Cached explanation of a general term (no personal data), so repeat taps use no quota. */
export async function getCachedExplanation(db: Db, key: string): Promise<string | null> {
  return (await read(db))[key]?.text ?? null;
}

export async function cacheExplanation(db: Db, key: string, text: string): Promise<void> {
  const all = await read(db);
  all[key] = { text, at: new Date().toISOString() };
  const keys = Object.keys(all).sort((a, b) => all[b].at.localeCompare(all[a].at));
  const trimmed = Object.fromEntries(keys.slice(0, MAX_ENTRIES).map((k) => [k, all[k]]));
  await setSetting(db, 'explain_cache', JSON.stringify(trimmed));
}
