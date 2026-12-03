import { gcm } from '@noble/ciphers/aes.js';
import { pbkdf2 } from '@noble/hashes/pbkdf2.js';
import { sha256 } from '@noble/hashes/sha2.js';

/**
 * .mhl container (all integers big-endian):
 *
 *   "MHL1" | iterations u32 | salt 16 | baseNonce 8 | chunk*
 *   chunk = ctLen u32 | AES-256-GCM(plain chunk) (ctLen includes the 16-byte tag)
 *
 * The key is PBKDF2-HMAC-SHA256(password, salt, iterations). Data is encrypted in chunks so large
 * backups never need to be held in memory at once. Each chunk uses nonce = baseNonce | counter
 * and authenticates a "final chunk" flag, so truncation, reordering and tampering are detected.
 */
export const MAGIC = new Uint8Array([0x4d, 0x48, 0x4c, 0x31]); // "MHL1"
export const DEFAULT_ITERATIONS = 100_000;
export const CHUNK_SIZE = 1024 * 1024;
const SALT_LEN = 16;
const BASE_NONCE_LEN = 8;
const TAG_LEN = 16;
const HEADER_LEN = 4 + 4 + SALT_LEN + BASE_NONCE_LEN;

export class BackupCryptoError extends Error {
  constructor(
    readonly code: 'bad-format' | 'wrong-password' | 'truncated',
    message: string,
  ) {
    super(message);
    this.name = 'BackupCryptoError';
  }
}

/** Anything that can hand out bytes in order (file handle, in-memory buffer …). */
export interface ByteSource {
  /** Returns up to `n` bytes; an empty array means end of input. */
  read(n: number): Promise<Uint8Array>;
}
export interface ByteSink {
  write(bytes: Uint8Array): Promise<void>;
}

export interface CryptoOptions {
  /** Defaults to 100 000 when encrypting; decrypting always uses the value from the file. */
  iterations?: number;
  chunkSize?: number;
  randomBytes: (n: number) => Uint8Array;
}

async function readFull(src: ByteSource, n: number): Promise<Uint8Array> {
  const out = new Uint8Array(n);
  let got = 0;
  while (got < n) {
    const part = await src.read(n - got);
    if (part.length === 0) break;
    out.set(part, got);
    got += part.length;
  }
  return got === n ? out : out.subarray(0, got);
}

const u32 = (n: number): Uint8Array => {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, n, false);
  return b;
};

const readU32 = (b: Uint8Array, at = 0): number =>
  new DataView(b.buffer, b.byteOffset).getUint32(at, false);

function deriveKey(password: string, salt: Uint8Array, iterations: number): Uint8Array {
  return pbkdf2(sha256, new TextEncoder().encode(password), salt, { c: iterations, dkLen: 32 });
}

function chunkNonce(base: Uint8Array, counter: number): Uint8Array {
  const nonce = new Uint8Array(12);
  nonce.set(base, 0);
  nonce.set(u32(counter), 8);
  return nonce;
}

const aad = (isFinal: boolean): Uint8Array => new Uint8Array([isFinal ? 1 : 0]);

export async function encryptStream(
  src: ByteSource,
  sink: ByteSink,
  password: string,
  opts: CryptoOptions,
): Promise<void> {
  const iterations = opts.iterations ?? DEFAULT_ITERATIONS;
  const chunkSize = opts.chunkSize ?? CHUNK_SIZE;
  const salt = opts.randomBytes(SALT_LEN);
  const baseNonce = opts.randomBytes(BASE_NONCE_LEN);
  const key = deriveKey(password, salt, iterations);

  const header = new Uint8Array(HEADER_LEN);
  header.set(MAGIC, 0);
  header.set(u32(iterations), 4);
  header.set(salt, 8);
  header.set(baseNonce, 8 + SALT_LEN);
  await sink.write(header);

  let current = await readFull(src, chunkSize);
  let counter = 0;
  for (;;) {
    // Look ahead one chunk so we know whether the current one is the last.
    const next = current.length === chunkSize ? await readFull(src, chunkSize) : new Uint8Array(0);
    const isFinal = next.length === 0;
    const ct = gcm(key, chunkNonce(baseNonce, counter), aad(isFinal)).encrypt(current);
    await sink.write(u32(ct.length));
    await sink.write(ct);
    if (isFinal) break;
    current = next;
    counter++;
  }
}

export async function decryptStream(
  src: ByteSource,
  sink: ByteSink,
  password: string,
): Promise<void> {
  const header = await readFull(src, HEADER_LEN);
  if (header.length < HEADER_LEN || MAGIC.some((b, i) => header[i] !== b)) {
    throw new BackupCryptoError('bad-format', 'This is not a CareVault backup file.');
  }
  const iterations = readU32(header, 4);
  if (iterations < 1 || iterations > 10_000_000) {
    throw new BackupCryptoError('bad-format', 'This backup file is damaged.');
  }
  const salt = header.subarray(8, 8 + SALT_LEN);
  const baseNonce = header.subarray(8 + SALT_LEN, HEADER_LEN);
  const key = deriveKey(password, salt, iterations);

  let counter = 0;
  let lenBytes = await readFull(src, 4);
  if (lenBytes.length < 4)
    throw new BackupCryptoError('truncated', 'This backup file is incomplete.');

  for (;;) {
    const ctLen = readU32(lenBytes);
    if (ctLen < TAG_LEN || ctLen > CHUNK_SIZE * 4 + TAG_LEN) {
      throw new BackupCryptoError('bad-format', 'This backup file is damaged.');
    }
    const ct = await readFull(src, ctLen);
    if (ct.length < ctLen)
      throw new BackupCryptoError('truncated', 'This backup file is incomplete.');

    const nextLen = await readFull(src, 4);
    const isFinal = nextLen.length === 0;
    if (!isFinal && nextLen.length < 4) {
      throw new BackupCryptoError('truncated', 'This backup file is incomplete.');
    }

    let plain: Uint8Array;
    try {
      plain = gcm(key, chunkNonce(baseNonce, counter), aad(isFinal)).decrypt(ct);
    } catch {
      throw new BackupCryptoError(
        counter === 0 ? 'wrong-password' : 'truncated',
        counter === 0
          ? 'Wrong password, or the backup file is damaged.'
          : 'This backup file is damaged or incomplete.',
      );
    }
    await sink.write(plain);
    if (isFinal) return;
    lenBytes = nextLen;
    counter++;
  }
}

/** In-memory helpers (tests and small payloads). */
export function bufferSource(data: Uint8Array): ByteSource {
  let pos = 0;
  return {
    read: async (n) => {
      const out = data.subarray(pos, pos + n);
      pos += out.length;
      return out;
    },
  };
}

export function bufferSink(): ByteSink & { bytes: () => Uint8Array } {
  const parts: Uint8Array[] = [];
  return {
    write: async (b) => {
      parts.push(b.slice());
    },
    bytes: () => {
      const total = parts.reduce((t, p) => t + p.length, 0);
      const out = new Uint8Array(total);
      let at = 0;
      for (const p of parts) {
        out.set(p, at);
        at += p.length;
      }
      return out;
    },
  };
}
