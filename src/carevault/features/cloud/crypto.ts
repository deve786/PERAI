import { gcm } from '@noble/ciphers/aes.js';
import { pbkdf2 } from '@noble/hashes/pbkdf2.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { getRandomBytes } from 'expo-crypto';

const enc = new TextEncoder();
export const toHex = (b: Uint8Array): string =>
  [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
export const fromHex = (h: string): Uint8Array =>
  Uint8Array.from(h.match(/.{2}/g)?.map((x) => parseInt(x, 16)) ?? []);

export const MIN_PASSWORD = 8;
export const normalizeEmail = (email: string): string => email.trim().toLowerCase();
export const isValidEmail = (email: string): boolean =>
  /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalizeEmail(email));

export interface AccountKeys {
  /**
   * What is sent to the server as the account "password". It is a one-way hash of the real password,
   * so the server never sees the password and cannot derive the encryption keys from it.
   */
  authSecret: string;
  /** Wraps the data key stored in the cloud (`key.enc`). */
  wrapKey: Uint8Array;
}

/**
 * Two independent PBKDF2 derivations (different salts): one proves who you are to the server,
 * the other protects the data key. Each costs about a second on a phone.
 */
export function deriveAccountKeys(
  email: string,
  password: string,
  iterations = 100_000,
): AccountKeys {
  const e = normalizeEmail(email);
  const pw = enc.encode(password);
  return {
    authSecret: toHex(
      pbkdf2(sha256, pw, enc.encode(`carevault-auth-v1:${e}`), { c: iterations, dkLen: 32 }),
    ),
    wrapKey: pbkdf2(sha256, pw, enc.encode(`carevault-wrap-v1:${e}`), { c: iterations, dkLen: 32 }),
  };
}

/** The random key that actually encrypts the backup. Changing the password only re-wraps it. */
export const generateDataKey = (random: (n: number) => Uint8Array = getRandomBytes): Uint8Array =>
  random(32);

const VERSION = 1;

/** version(1) | nonce(12) | AES-256-GCM ciphertext+tag. */
export function seal(
  key: Uint8Array,
  plain: Uint8Array,
  random: (n: number) => Uint8Array = getRandomBytes,
): Uint8Array {
  const nonce = random(12);
  const ct = gcm(key, nonce).encrypt(plain);
  const out = new Uint8Array(1 + 12 + ct.length);
  out[0] = VERSION;
  out.set(nonce, 1);
  out.set(ct, 13);
  return out;
}

export class WrongKeyError extends Error {
  constructor() {
    super('wrong_key');
  }
}

export function open(key: Uint8Array, sealed: Uint8Array): Uint8Array {
  if (sealed.length < 13 + 16 || sealed[0] !== VERSION) throw new WrongKeyError();
  try {
    return gcm(key, sealed.subarray(1, 13)).decrypt(sealed.subarray(13));
  } catch {
    throw new WrongKeyError();
  }
}

export const wrapDataKey = (wrapKey: Uint8Array, dataKey: Uint8Array): Uint8Array =>
  seal(wrapKey, dataKey);
export const unwrapDataKey = (wrapKey: Uint8Array, sealed: Uint8Array): Uint8Array =>
  open(wrapKey, sealed);

/** Server-side object name for a file: keyed with the data key, so the real path is never sent. */
export const objectNameFor = (dataKey: Uint8Array, relativePath: string): string => {
  const p = enc.encode(`path:${relativePath}`);
  const input = new Uint8Array(dataKey.length + p.length);
  input.set(dataKey, 0);
  input.set(p, dataKey.length);
  return `f/${toHex(sha256(input))}.enc`;
};
