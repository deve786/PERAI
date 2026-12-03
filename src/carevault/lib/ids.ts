import { randomUUID } from 'expo-crypto';

/** UUID v4 — safe to generate offline and merge later (cloud sync). */
export const newId = (): string => randomUUID();

/** Current instant as an ISO-8601 string; used for created_at / updated_at / deleted_at. */
export const nowIso = (): string => new Date().toISOString();
