import { cloudRequestSchema, MAX_BACKUP_BYTES } from '@shared/cloud-protocol';
import { Directory, File, FileMode } from 'expo-file-system';

import type { Db } from '@cv/db/client';
import { DB_NAME, databaseDirectoryUri } from '@cv/db/client';
import { fileFromRelative, filesRoot } from '@cv/lib/files';
import { isOnline } from '@cv/lib/network';
import { nowIso } from '@cv/lib/ids';

import { getSupabase, isConfigured, supabaseUrl } from '@/sync/client';
import {
  freshStagingDir,
  restoreFromStaging,
  RestoreError,
  type BackupManifest,
} from '../backup/service';
import { getOrCreateDbKey } from '../security/dbKey';
import { getSetting } from '../settings/queries';
import {
  deriveAccountKeys,
  fromHex,
  generateDataKey,
  normalizeEmail,
  objectNameFor,
  open,
  seal,
  toHex,
  unwrapDataKey,
  wrapDataKey,
  WrongKeyError,
} from './crypto';
import {
  clearCloudCredentials,
  getStoredDataKey,
  getStoredEmail,
  patchState,
  readState,
  storeDataKey,
  storeEmail,
} from './state';

const BUCKET = 'cloud-backups';
/**
 * Health cloud backup signs in with PERAI's own backup account: one email, one password, one
 * session. The password is only used here to open the health data key, which is wrapped with it.
 */
const supabase = () => (isConfigured() ? getSupabase() : null);

async function getAccessToken(): Promise<string | null> {
  const sb = supabase();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  return data.session?.access_token ?? null;
}

export const cloudConfigured = (): boolean => isConfigured();

export type CloudErrorCode =
  | 'not_configured'
  | 'offline'
  | 'unauthorized'
  | 'account_required'
  | 'bad_credentials'
  | 'email_taken'
  | 'weak_password'
  | 'too_large'
  | 'server'
  | 'no_backup'
  | 'wrong_key';

export class CloudError extends Error {
  constructor(
    public readonly code: CloudErrorCode,
    detail?: string,
  ) {
    super(detail ?? code);
  }
}

async function call<T>(body: unknown): Promise<T> {
  const parsed = cloudRequestSchema.parse(body);
  const token = await getAccessToken();
  if (!isConfigured()) throw new CloudError('not_configured');
  if (!token) throw new CloudError('unauthorized');
  let res: Response;
  try {
    res = await fetch(`${supabaseUrl()}/functions/v1/cloud-backup`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify(parsed),
    });
  } catch {
    throw new CloudError('offline');
  }
  if (res.status === 403) throw new CloudError('account_required');
  if (res.status === 413) throw new CloudError('too_large');
  if (res.status === 404) throw new CloudError('no_backup');
  if (!res.ok) throw new CloudError('server', `http ${res.status}`);
  return (await res.json()) as T;
}

/** File.write() is async; a synchronous handle guarantees the bytes are on disk before we move on. */
function writeFileSync(file: File, bytes: Uint8Array): void {
  if (!file.parentDirectory.exists) file.parentDirectory.create({ intermediates: true });
  if (!file.exists) file.create();
  const h = file.open(FileMode.Truncate);
  try {
    h.writeBytesSync(bytes);
  } finally {
    h.close();
  }
}

const chunked = <T>(a: T[], n: number): T[][] =>
  Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, (i + 1) * n));

// ------------------------------------------------------------- local files
export interface LocalFile {
  path: string;
  size: number;
}

/** Every stored file (documents, thumbnails, voice notes, summaries) as paths relative to the files root. */
export function walkFiles(dir: Directory = filesRoot(), prefix = ''): LocalFile[] {
  const out: LocalFile[] = [];
  for (const e of dir.list()) {
    if (e instanceof Directory) out.push(...walkFiles(e, `${prefix}${e.name}/`));
    else out.push({ path: `${prefix}${e.name}`, size: e.size ?? 0 });
  }
  return out;
}

// ----------------------------------------------------------------- account
/** Signed in with an email account that has a data key on this phone. */
export async function cloudAccount(): Promise<{ email: string } | null> {
  const [email, dk] = await Promise.all([getStoredEmail(), getStoredDataKey()]);
  return email && dk ? { email } : null;
}

async function uploadSmall(name: 'key.enc', bytes: Uint8Array): Promise<void> {
  const sb = supabase();
  if (!sb) throw new CloudError('not_configured');
  const r = await call<{ urls: Record<string, { token: string; path: string }> }>({
    action: 'sign_put',
    names: [name],
    total_bytes: bytes.length,
  });
  const u = r.urls[name];
  const body = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
  const { error } = await sb.storage.from(BUCKET).uploadToSignedUrl(u.path, u.token, body, {
    upsert: true,
    contentType: 'application/octet-stream',
  });
  if (error) throw new CloudError('server', error.message);
}

async function downloadObject(name: string): Promise<Uint8Array> {
  const r = await call<{ urls: Record<string, string> }>({ action: 'sign_get', names: [name] });
  const res = await fetch(r.urls[name]);
  if (!res.ok) throw new CloudError('server', `download ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

function mapAuthError(message: string, status?: number): CloudError {
  const m = message.toLowerCase();
  if (m.includes('already registered') || m.includes('already been registered'))
    return new CloudError('email_taken');
  if (m.includes('invalid login') || m.includes('invalid credentials'))
    return new CloudError('bad_credentials');
  if (m.includes('password') && (m.includes('weak') || m.includes('at least')))
    return new CloudError('weak_password');
  if (m.includes('network') || m.includes('fetch')) return new CloudError('offline');
  return new CloudError('server', status ? `${message} (${status})` : message);
}

/**
 * Opens the health data key with the password, making a new one the first time. The sign-in itself
 * is PERAI's: this needs that session, and it has to be the same email.
 */
async function connectAccount(email: string, password: string): Promise<{ hasBackup: boolean }> {
  const sb = supabase();
  if (!sb) throw new CloudError('not_configured');
  if (!(await isOnline())) throw new CloudError('offline');
  const e = normalizeEmail(email);
  const { data } = await sb.auth.getSession();
  if (!data.session) {
    throw new CloudError('unauthorized', 'Sign in to PERAI backup first (More > Backup).');
  }
  if (data.session.user.email && normalizeEmail(data.session.user.email) !== e) {
    throw new CloudError('bad_credentials');
  }
  const k = deriveAccountKeys(e, password);
  let dk: Uint8Array;
  let hasBackup = true;
  try {
    dk = unwrapDataKey(k.wrapKey, await downloadObject('key.enc'));
  } catch (err) {
    if (err instanceof WrongKeyError) throw new CloudError('bad_credentials');
    if (err instanceof CloudError && err.code === 'no_backup') {
      hasBackup = false;
      dk = generateDataKey();
      await uploadSmall('key.enc', wrapDataKey(k.wrapKey, dk));
    } else throw err;
  }
  await storeDataKey(toHex(dk));
  await storeEmail(e);
  patchState({ uploaded: [], lastError: null, dirty: true });
  return { hasBackup };
}

/** Turns health backup on for this phone (first time: makes the data key). */
export async function signUpCloud(email: string, password: string): Promise<void> {
  await connectAccount(email, password);
}

/** Turns health backup on for this phone; an existing cloud copy's key is opened with the password. */
export async function signInCloud(
  email: string,
  password: string,
): Promise<{ hasBackup: boolean }> {
  return connectAccount(email, password);
}

export async function signOutCloud(): Promise<void> {
  await clearCloudCredentials();
  patchState({ dirty: false, lastError: null, uploaded: [] });
}

/** Re-wraps the data key with a new password. The sign-in password is changed in PERAI's backup account. */
export async function changeCloudPassword(oldPassword: string, newPassword: string): Promise<void> {
  const email = await getStoredEmail();
  const dkHex = await getStoredDataKey();
  if (!supabase() || !email || !dkHex) throw new CloudError('account_required');
  try {
    unwrapDataKey(deriveAccountKeys(email, oldPassword).wrapKey, await downloadObject('key.enc'));
  } catch (err) {
    if (err instanceof WrongKeyError) throw new CloudError('bad_credentials');
    throw err;
  }
  await uploadSmall('key.enc', wrapDataKey(deriveAccountKeys(email, newPassword).wrapKey, fromHex(dkHex)));
}

/** Removes the cloud copy from the server. */
export async function deleteCloudCopy(): Promise<void> {
  await call({ action: 'delete_all' });
  patchState({ uploaded: [], lastBackupAt: null });
}

// ------------------------------------------------------------------ backup
export interface BackupResult {
  uploadedFiles: number;
  totalFiles: number;
}

/**
 * Incremental, client-side-encrypted backup: the database snapshot and a manifest are re-uploaded
 * each time; documents are uploaded once. Files go first, the manifest last, so a run that stops
 * half-way never leaves a manifest pointing at missing files.
 */
export async function runCloudBackup(
  db: Db,
  _opts: { force?: boolean } = {},
): Promise<BackupResult | null> {
  const st = readState();
  if (st.running) return null;
  const dkHex = await getStoredDataKey();
  if (!dkHex || !cloudConfigured()) return null;
  if (!(await isOnline())) {
    patchState({ dirty: true });
    return null;
  }
  const sb = supabase();
  if (!sb) return null;
  const dk = fromHex(dkHex);

  patchState({ running: true });
  let step = 'start';
  try {
    step = 'snapshot';
    await db.$client.execAsync('PRAGMA wal_checkpoint(TRUNCATE);');
    const dbSealed = seal(dk, new File(`${databaseDirectoryUri()}/${DB_NAME}`).bytesSync());

    step = 'list files';
    const local = walkFiles();
    const known = new Set(st.uploaded);
    const entries = local.map((f) => ({ ...f, name: objectNameFor(dk, f.path) }));
    const fresh = entries.filter((e) => !known.has(e.name));

    step = 'manifest';
    const manifest: BackupManifest & { files: { path: string; name: string; size: number }[] } = {
      format: 1,
      app: 'myhealth-locker',
      createdAt: nowIso(),
      dbKey: await getOrCreateDbKey(),
      dbName: DB_NAME,
      counts: { visits: 0, documents: entries.length },
      files: entries.map((e) => ({ path: e.path, name: e.name, size: e.size })),
    };
    const manifestSealed = seal(dk, new TextEncoder().encode(JSON.stringify(manifest)));

    const total =
      dbSealed.length + manifestSealed.length + entries.reduce((s, e) => s + e.size + 29, 0);
    if (total > MAX_BACKUP_BYTES) throw new CloudError('too_large');

    step = 'sign';
    const names = [...fresh.map((e) => e.name), 'db.enc', 'manifest.enc'];
    const signed: Record<string, { token: string; path: string }> = {};
    for (const batch of chunked(names, 100)) {
      Object.assign(
        signed,
        (
          await call<{ urls: Record<string, { token: string; path: string }> }>({
            action: 'sign_put',
            names: batch,
            total_bytes: total,
          })
        ).urls,
      );
    }

    const upload = async (name: string, bytes: Uint8Array) => {
      const u = signed[name];
      const body = bytes.buffer.slice(
        bytes.byteOffset,
        bytes.byteOffset + bytes.byteLength,
      ) as ArrayBuffer;
      const { error } = await sb.storage.from(BUCKET).uploadToSignedUrl(u.path, u.token, body, {
        upsert: true,
        contentType: 'application/octet-stream',
      });
      if (error) throw new CloudError('server', error.message);
    };

    const done = [...st.uploaded];
    step = 'upload files';
    for (const e of fresh) {
      let bytes: Uint8Array;
      try {
        bytes = fileFromRelative(e.path).bytesSync();
      } catch {
        continue; // removed while backing up
      }
      await upload(e.name, seal(dk, bytes));
      done.push(e.name);
      patchState({ uploaded: done });
    }
    step = 'upload database';
    await upload('db.enc', dbSealed);
    step = 'upload manifest';
    await upload('manifest.enc', manifestSealed);

    patchState({ lastBackupAt: nowIso(), lastError: null, dirty: false, uploaded: done });
    return { uploadedFiles: fresh.length, totalFiles: entries.length };
  } catch (e) {
    patchState({ lastError: describeFailure(step, e), dirty: true });
    throw e;
  } finally {
    patchState({ running: false });
  }
}

/** "step: code" for known errors, "step: Name: message" otherwise (error text only, never data). */
export function describeFailure(step: string, e: unknown): string {
  if (e instanceof CloudError)
    return `${step}: ${e.code}${e.message !== e.code ? ` (${e.message})` : ''}`;
  if (e instanceof Error) return `${step}: ${e.name}: ${e.message}`.slice(0, 240);
  return `${step}: ${String(e)}`.slice(0, 240);
}

export async function wifiOnly(db: Db): Promise<boolean> {
  return (await getSetting(db, 'cloud_wifi_only')) !== 'false';
}

// ----------------------------------------------------------------- restore
export type RestoreStep = 'signin' | 'database' | 'files' | 'replace';

/** Signs in, downloads, decrypts and swaps in the cloud backup. The caller re-opens the database afterwards. */
export async function restoreFromCloud(
  email: string,
  password: string,
  onStep: (s: RestoreStep, detail?: string) => void = () => undefined,
): Promise<void> {
  if (!cloudConfigured()) throw new CloudError('not_configured');
  if (!(await isOnline())) throw new CloudError('offline');
  onStep('signin');
  const sb = supabase();
  if (!sb) throw new CloudError('not_configured');
  const e = normalizeEmail(email);
  const k = deriveAccountKeys(e, password);
  // PERAI's own sign-in, so restoring on a new phone brings the account back too.
  const { error } = await sb.auth.signInWithPassword({ email: e, password });
  if (error) throw mapAuthError(error.message, error.status);

  let manifest: BackupManifest & { files: { path: string; name: string; size: number }[] };
  let dk: Uint8Array;
  try {
    dk = unwrapDataKey(k.wrapKey, await downloadObject('key.enc'));
    manifest = JSON.parse(
      new TextDecoder().decode(open(dk, await downloadObject('manifest.enc'))),
    ) as typeof manifest;
    onStep('database');
    const dbBytes = open(dk, await downloadObject('db.enc'));

    const staging = freshStagingDir('cv-cloud-restore');
    try {
      const dbDir = new Directory(staging, 'db');
      dbDir.create({ intermediates: true });
      writeFileSync(new File(dbDir, DB_NAME), dbBytes);

      const urls: Record<string, string> = {};
      for (const batch of chunked(
        manifest.files.map((f) => f.name),
        100,
      )) {
        Object.assign(
          urls,
          (await call<{ urls: Record<string, string> }>({ action: 'sign_get', names: batch })).urls,
        );
      }
      let n = 0;
      for (const f of manifest.files) {
        onStep('files', `${++n} / ${manifest.files.length}`);
        const res = await fetch(urls[f.name]);
        if (!res.ok) throw new CloudError('server', `download ${res.status}`);
        writeFileSync(
          new File(new Directory(staging, 'files'), f.path),
          open(dk, new Uint8Array(await res.arrayBuffer())),
        );
      }
      if (!new Directory(staging, 'files').exists)
        new Directory(staging, 'files').create({ intermediates: true });

      onStep('replace');
      await restoreFromStaging(staging, manifest);
    } finally {
      try {
        staging.delete();
      } catch {
        // already gone
      }
    }
  } catch (err) {
    if (err instanceof WrongKeyError) throw new CloudError('bad_credentials');
    if (err instanceof CloudError) throw err;
    if (err instanceof RestoreError) throw new CloudError('server', err.message);
    throw new CloudError('server', err instanceof Error ? err.message : 'restore failed');
  }
  // Keep backing up from this phone under the same account.
  await storeDataKey(toHex(dk));
  await storeEmail(e);
  patchState({
    uploaded: manifest.files.map((f) => f.name),
    lastBackupAt: nowIso(),
    lastError: null,
    dirty: false,
  });
}
