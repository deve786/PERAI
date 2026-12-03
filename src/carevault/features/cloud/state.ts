import { File, Paths } from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';

/**
 * Cloud-backup bookkeeping lives OUTSIDE the database on purpose: writing it must not look like a
 * data change (which would trigger another backup).
 */
export interface CloudState {
  /** Object names already uploaded (immutable files: uploaded once). */
  uploaded: string[];
  lastBackupAt: string | null;
  lastError: string | null;
  /** True when data changed since the last successful backup. */
  dirty: boolean;
  running: boolean;
}

const EMPTY: CloudState = {
  uploaded: [],
  lastBackupAt: null,
  lastError: null,
  dirty: false,
  running: false,
};
const file = () => new File(Paths.document, 'cloud-state.json');

let cache: CloudState | null = null;
const listeners = new Set<(s: CloudState) => void>();

export function readState(): CloudState {
  if (cache) return cache;
  try {
    cache = { ...EMPTY, ...(JSON.parse(file().textSync()) as Partial<CloudState>), running: false };
  } catch {
    cache = { ...EMPTY };
  }
  return cache;
}

export function patchState(p: Partial<CloudState>): CloudState {
  cache = { ...readState(), ...p };
  try {
    const f = file();
    if (!f.exists) f.create();
    f.write(JSON.stringify({ ...cache, running: false }));
  } catch {
    // state is best-effort; the next run recomputes
  }
  listeners.forEach((l) => l(cache as CloudState));
  return cache;
}

export function subscribeState(l: (s: CloudState) => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export const resetState = (): CloudState => patchState({ ...EMPTY });

const DATA_KEY = 'cloud.dataKey';
const EMAIL = 'cloud.email';

/** The data key (hex) lives in the secure keychain on this phone, like the database key. */
export const getStoredDataKey = (): Promise<string | null> => SecureStore.getItemAsync(DATA_KEY);
export const storeDataKey = (hex: string): Promise<void> => SecureStore.setItemAsync(DATA_KEY, hex);
export const getStoredEmail = (): Promise<string | null> => SecureStore.getItemAsync(EMAIL);
export const storeEmail = (e: string): Promise<void> => SecureStore.setItemAsync(EMAIL, e);

export async function clearCloudCredentials(): Promise<void> {
  await SecureStore.deleteItemAsync(DATA_KEY);
  await SecureStore.deleteItemAsync(EMAIL);
}
