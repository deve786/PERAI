export const SUPABASE_URL = process.env.EXPO_PUBLIC_CAREVAULT_SUPABASE_URL ?? '';
export const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_CAREVAULT_SUPABASE_ANON_KEY ?? '';

/** False until the backend URL and key are set (see supabase/README.md). */
export const aiBackendConfigured = (): boolean => !!SUPABASE_URL && !!SUPABASE_ANON_KEY;

export const DAILY_LIMIT = 50;
