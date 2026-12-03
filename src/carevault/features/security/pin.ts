import { pbkdf2 } from '@noble/hashes/pbkdf2.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { getRandomBytes } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

const PIN_KEY = 'mhl.pin.v1';
const ITERATIONS = 20_000;

interface StoredPin {
  salt: string;
  hash: string;
  iterations: number;
}

const toHex = (b: Uint8Array): string =>
  Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

export function derivePinHash(pin: string, saltHex: string, iterations = ITERATIONS): string {
  const salt = Uint8Array.from(saltHex.match(/../g) ?? [], (h) => parseInt(h, 16));
  return toHex(pbkdf2(sha256, new TextEncoder().encode(pin), salt, { c: iterations, dkLen: 32 }));
}

/** Constant-time string comparison (equal-length hex digests). */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Stores a salted PBKDF2 hash of the PIN in the secure store. The PIN itself is never stored. */
export async function savePin(pin: string): Promise<void> {
  const salt = toHex(getRandomBytes(16));
  const record: StoredPin = { salt, hash: derivePinHash(pin, salt), iterations: ITERATIONS };
  await SecureStore.setItemAsync(PIN_KEY, JSON.stringify(record));
}

export async function hasPin(): Promise<boolean> {
  return (await SecureStore.getItemAsync(PIN_KEY)) !== null;
}

export async function verifyPin(pin: string): Promise<boolean> {
  const raw = await SecureStore.getItemAsync(PIN_KEY);
  if (!raw) return false;
  const rec = JSON.parse(raw) as StoredPin;
  return safeEqual(derivePinHash(pin, rec.salt, rec.iterations), rec.hash);
}

export async function clearPin(): Promise<void> {
  await SecureStore.deleteItemAsync(PIN_KEY);
}
