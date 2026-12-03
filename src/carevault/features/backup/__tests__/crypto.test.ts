import { randomBytes } from 'node:crypto';

import {
  BackupCryptoError,
  bufferSink,
  bufferSource,
  decryptStream,
  encryptStream,
  MAGIC,
} from '../crypto';

const fastOpts = {
  iterations: 1000,
  chunkSize: 64,
  randomBytes: (n: number) => new Uint8Array(randomBytes(n)),
};

async function encrypt(data: Uint8Array, password: string): Promise<Uint8Array> {
  const sink = bufferSink();
  await encryptStream(bufferSource(data), sink, password, fastOpts);
  return sink.bytes();
}

async function decrypt(blob: Uint8Array, password: string): Promise<Uint8Array> {
  const sink = bufferSink();
  await decryptStream(bufferSource(blob), sink, password);
  return sink.bytes();
}

const sample = (n: number): Uint8Array =>
  Uint8Array.from({ length: n }, (_, i) => (i * 31 + 7) % 256);

describe('backup encryption round trip', () => {
  it.each([0, 1, 63, 64, 65, 128, 1000])('restores %i bytes exactly', async (size) => {
    const data = sample(size);
    const blob = await encrypt(data, 'correct horse');
    expect(Array.from(await decrypt(blob, 'correct horse'))).toEqual(Array.from(data));
  });

  it('starts with the MHL1 magic and contains no plaintext', async () => {
    const data = new TextEncoder().encode('SECRET-HEALTH-RECORD '.repeat(20));
    const blob = await encrypt(data, 'pw');
    expect(Array.from(blob.subarray(0, 4))).toEqual(Array.from(MAGIC));
    expect(Buffer.from(blob).includes(Buffer.from('SECRET-HEALTH'))).toBe(false);
  });

  it('uses a fresh salt and nonce every time', async () => {
    const data = sample(100);
    const a = await encrypt(data, 'pw');
    const b = await encrypt(data, 'pw');
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(false);
  });
});

describe('backup encryption failures', () => {
  it('rejects the wrong password', async () => {
    const blob = await encrypt(sample(200), 'right');
    await expect(decrypt(blob, 'wrong')).rejects.toMatchObject({ code: 'wrong-password' });
  });

  it('rejects files that are not backups', async () => {
    await expect(
      decrypt(new TextEncoder().encode('hello world, not a backup'), 'x'),
    ).rejects.toMatchObject({
      code: 'bad-format',
    });
    await expect(decrypt(new Uint8Array(3), 'x')).rejects.toBeInstanceOf(BackupCryptoError);
  });

  it('detects a flipped bit anywhere in the data', async () => {
    const blob = await encrypt(sample(300), 'pw');
    for (const at of [40, 60, blob.length - 1]) {
      const bad = blob.slice();
      bad[at] ^= 0x01;
      await expect(decrypt(bad, 'pw')).rejects.toBeInstanceOf(BackupCryptoError);
    }
  });

  it('detects truncation, even exactly at a chunk boundary', async () => {
    const blob = await encrypt(sample(300), 'pw'); // several 64-byte chunks
    // chop the last chunk (len prefix + 64+16 bytes) -> remaining chunks are no longer "final"
    const chopped = blob.slice(0, blob.length - (4 + 16 + 44));
    await expect(decrypt(chopped, 'pw')).rejects.toBeInstanceOf(BackupCryptoError);
    await expect(decrypt(blob.slice(0, blob.length - 5), 'pw')).rejects.toBeInstanceOf(
      BackupCryptoError,
    );
  });

  it('detects reordered chunks', async () => {
    const blob = await encrypt(sample(200), 'pw');
    // header = 4+4+16+8 = 32; each full chunk = 4 + 64 + 16 = 84 bytes
    const header = blob.slice(0, 32);
    const c0 = blob.slice(32, 32 + 84);
    const c1 = blob.slice(32 + 84, 32 + 168);
    const rest = blob.slice(32 + 168);
    const swapped = new Uint8Array([...header, ...c1, ...c0, ...rest]);
    await expect(decrypt(swapped, 'pw')).rejects.toBeInstanceOf(BackupCryptoError);
  });
});
