import {
  deriveAccountKeys,
  fromHex,
  generateDataKey,
  isValidEmail,
  normalizeEmail,
  objectNameFor,
  open,
  seal,
  toHex,
  unwrapDataKey,
  wrapDataKey,
  WrongKeyError,
} from '../crypto';

const keys = (e: string, p: string) => deriveAccountKeys(e, p, 1000);

describe('email', () => {
  it('normalises and validates', () => {
    expect(normalizeEmail('  Asha@Example.COM ')).toBe('asha@example.com');
    expect(isValidEmail('asha@example.com')).toBe(true);
    expect(isValidEmail('asha@example')).toBe(false);
    expect(isValidEmail('not an email')).toBe(false);
  });
});

describe('account keys', () => {
  it('are stable for the same email (any case) and password', () => {
    const a = keys('asha@example.com', 'correct horse');
    const b = keys(' ASHA@example.com', 'correct horse');
    expect(a.authSecret).toBe(b.authSecret);
    expect([...a.wrapKey]).toEqual([...b.wrapKey]);
  });
  it('differ for another password or email', () => {
    const a = keys('asha@example.com', 'correct horse');
    expect(keys('asha@example.com', 'correct horsf').authSecret).not.toBe(a.authSecret);
    expect(keys('ravi@example.com', 'correct horse').authSecret).not.toBe(a.authSecret);
  });
  it('keep what the server sees independent of the encryption key', () => {
    const a = keys('asha@example.com', 'correct horse');
    expect(a.authSecret).toMatch(/^[0-9a-f]{64}$/);
    expect(a.authSecret).not.toBe(toHex(a.wrapKey));
    expect(a.authSecret).not.toContain('correct');
  });
});

describe('data key wrapping', () => {
  it('unwraps with the same password and fails with another', () => {
    const dk = generateDataKey();
    const wrapped = wrapDataKey(keys('a@b.co', 'password one').wrapKey, dk);
    expect([...unwrapDataKey(keys('a@b.co', 'password one').wrapKey, wrapped)]).toEqual([...dk]);
    expect(() => unwrapDataKey(keys('a@b.co', 'password two').wrapKey, wrapped)).toThrow(
      WrongKeyError,
    );
  });
  it('lets the password change without re-encrypting data (only the wrapper changes)', () => {
    const dk = generateDataKey();
    const data = seal(dk, new TextEncoder().encode('visit'));
    const w2 = wrapDataKey(keys('a@b.co', 'new password').wrapKey, dk);
    const dk2 = unwrapDataKey(keys('a@b.co', 'new password').wrapKey, w2);
    expect(new TextDecoder().decode(open(dk2, data))).toBe('visit');
  });
});

describe('seal / open', () => {
  const dk = generateDataKey();
  const data = new TextEncoder().encode('{"visit":"private"}');
  it('round-trips and hides the plaintext', () => {
    const s = seal(dk, data);
    expect(new TextDecoder().decode(s)).not.toContain('private');
    expect([...open(dk, s)]).toEqual([...data]);
  });
  it('uses a fresh nonce each time', () => {
    expect([...seal(dk, data)]).not.toEqual([...seal(dk, data)]);
  });
  it('rejects the wrong key and tampering', () => {
    const s = seal(dk, data);
    expect(() => open(generateDataKey(), s)).toThrow(WrongKeyError);
    const t = Uint8Array.from(s);
    t[t.length - 1] ^= 1;
    expect(() => open(dk, t)).toThrow(WrongKeyError);
    expect(() => open(dk, new Uint8Array(5))).toThrow(WrongKeyError);
  });
});

describe('objectNameFor', () => {
  it('hides the path, is deterministic and depends on the data key', () => {
    const dk = generateDataKey();
    const n = objectNameFor(dk, 'documents/v1/photo.jpg');
    expect(n).toMatch(/^f\/[0-9a-f]{64}\.enc$/);
    expect(n).not.toContain('photo');
    expect(objectNameFor(dk, 'documents/v1/photo.jpg')).toBe(n);
    expect(objectNameFor(generateDataKey(), 'documents/v1/photo.jpg')).not.toBe(n);
  });
  it('hex helpers round-trip', () => {
    expect(toHex(fromHex('00ff10'))).toBe('00ff10');
  });
});
