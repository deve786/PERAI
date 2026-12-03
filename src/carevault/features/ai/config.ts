/**
 * Which Supabase project CareVault talks to.
 *
 * Cloud backup lives in PERAI's own project, so by default it is the same one
 * PERAI signs in to. Smart reading, the assistant and voice transcription need
 * their own functions on a project of their own: they stay off until
 * EXPO_PUBLIC_CAREVAULT_SUPABASE_URL / _ANON_KEY point at one.
 */
const OWN_URL = process.env.EXPO_PUBLIC_CAREVAULT_SUPABASE_URL ?? '';
const OWN_KEY = process.env.EXPO_PUBLIC_CAREVAULT_SUPABASE_ANON_KEY ?? '';

export const SUPABASE_URL = OWN_URL || (process.env.EXPO_PUBLIC_SUPABASE_URL ?? '');
export const SUPABASE_ANON_KEY = OWN_KEY || (process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '');

/** False until a project with the AI functions is set (see carevault-backend/README-MERGE.md). */
export const aiBackendConfigured = (): boolean => !!OWN_URL && !!OWN_KEY;

export const DAILY_LIMIT = 50;
