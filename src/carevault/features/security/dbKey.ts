import { getRandomBytes } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

const KEY_NAME = 'mhl.db.key.v1';

const toHex = (bytes: Uint8Array): string =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

/**
 * Returns the 256-bit SQLCipher key (hex), generating and storing it on first run.
 * The key only ever lives in the OS keystore via expo-secure-store.
 */
export async function getOrCreateDbKey(): Promise<string> {
  const existing = await SecureStore.getItemAsync(KEY_NAME);
  if (existing) return existing;
  const key = toHex(getRandomBytes(32));
  await SecureStore.setItemAsync(KEY_NAME, key);
  return key;
}

export async function deleteDbKey(): Promise<void> {
  await SecureStore.deleteItemAsync(KEY_NAME);
}

/** Used by restore: adopt the key that belongs to the restored database file. */
export async function setDbKey(key: string): Promise<void> {
  await SecureStore.setItemAsync(KEY_NAME, key);
}
