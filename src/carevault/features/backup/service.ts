import { sql } from 'drizzle-orm';
import { getRandomBytes } from 'expo-crypto';
import { Directory, File, FileMode, Paths } from 'expo-file-system';
import { unzip, zip } from 'react-native-zip-archive';

import { closeDb, databaseDirectoryUri, DB_NAME, type Db } from '@cv/db/client';
import { openDatabaseSync } from 'expo-sqlite';

import { getOrCreateDbKey, setDbKey } from '@cv/features/security/dbKey';
import { STRIP_CHATS_SQL } from './chats';
import { pauseOrphanCleanup } from '@cv/features/documents/cleanup';
import { FILES_DIR_NAME, filesRoot } from '@cv/lib/files';
import { nowIso } from '@cv/lib/ids';

import { getSetting, setSetting } from '../settings/queries';
import { decryptStream, encryptStream, type ByteSink, type ByteSource } from './crypto';

export const BACKUP_EXTENSION = 'mhl';
const MANIFEST_NAME = 'manifest.json';

export interface BackupManifest {
  format: 1;
  app: 'myhealth-locker';
  createdAt: string;
  /** SQLCipher key of the bundled database. Safe because the whole archive is encrypted. */
  dbKey: string;
  dbName: string;
  counts: { visits: number; documents: number };
}

export type BackupStep = 'prepare' | 'compress' | 'encrypt' | 'decrypt' | 'extract' | 'replace';

/** zip/unzip libraries want plain paths, not file:// URIs. */
const plain = (uri: string): string => decodeURIComponent(uri.replace(/^file:\/\//, ''));

const handleSource = (file: File): { source: ByteSource; close: () => void } => {
  const handle = file.open(FileMode.ReadOnly);
  return {
    source: { read: async (n) => handle.readBytes(n) },
    close: () => handle.close(),
  };
};

const handleSink = (file: File): { sink: ByteSink; close: () => void } => {
  if (!file.exists) file.create();
  const handle = file.open(FileMode.Truncate);
  return {
    sink: { write: async (bytes) => handle.writeBytes(bytes) },
    close: () => handle.close(),
  };
};

function freshDir(name: string): Directory {
  const dir = new Directory(Paths.cache, name);
  if (dir.exists) dir.delete();
  dir.create({ intermediates: true });
  return dir;
}

function removeIfExists(item: File | Directory): void {
  try {
    if (item.exists) item.delete();
  } catch {
    // best effort
  }
}

/** Yield to the UI so the progress text can repaint before a CPU-heavy step (PBKDF2). */
const nextTick = (): Promise<void> => new Promise((r) => setTimeout(r, 30));

export function backupFileName(now: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `myhealth-locker-${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(
    now.getHours(),
  )}${p(now.getMinutes())}.${BACKUP_EXTENSION}`;
}

/**
 * Builds an encrypted backup: database + every stored file + a manifest, zipped, then
 * AES-256-GCM encrypted with a PBKDF2-derived key. Returns the file to hand to the share sheet.
 */
export async function createBackup(
  db: Db,
  password: string,
  onStep: (s: BackupStep) => void = () => undefined,
): Promise<File> {
  onStep('prepare');
  await db.$client.execAsync('PRAGMA wal_checkpoint(TRUNCATE);');

  const staging = freshDir('mhl-backup');
  const zipFile = new File(Paths.cache, 'mhl-backup.zip');
  removeIfExists(zipFile);
  const out = new File(Paths.cache, backupFileName());
  removeIfExists(out);

  try {
    const dbDir = new Directory(staging, 'db');
    dbDir.create({ intermediates: true });
    await new File(`${databaseDirectoryUri()}/${DB_NAME}`).copy(new File(dbDir, DB_NAME));

    // "Include assistant chats in backup" off: delete them from the copy only.
    if ((await getSetting(db, 'include_chats_in_backup')) === 'false') {
      const copy = openDatabaseSync(DB_NAME, {}, plain(dbDir.uri));
      try {
        copy.execSync(`PRAGMA key = "x'${await getOrCreateDbKey()}'";`);
        copy.execSync(STRIP_CHATS_SQL);
        copy.execSync('VACUUM;');
      } finally {
        copy.closeSync();
      }
    }

    const counts = await db.get<{ v: number; d: number }>(
      sql`SELECT (SELECT count(*) FROM visits WHERE deleted_at IS NULL) AS v,
                 (SELECT count(*) FROM documents WHERE deleted_at IS NULL) AS d`,
    );
    const manifest: BackupManifest = {
      format: 1,
      app: 'myhealth-locker',
      createdAt: nowIso(),
      dbKey: await getOrCreateDbKey(),
      dbName: DB_NAME,
      counts: { visits: counts?.v ?? 0, documents: counts?.d ?? 0 },
    };
    const manifestFile = new File(staging, MANIFEST_NAME);
    manifestFile.create();
    await manifestFile.write(JSON.stringify(manifest));

    onStep('compress');
    await zip(
      [plain(manifestFile.uri), plain(dbDir.uri), plain(filesRoot().uri)],
      plain(zipFile.uri),
    );

    onStep('encrypt');
    await nextTick();
    const input = handleSource(zipFile);
    const output = handleSink(out);
    try {
      await encryptStream(input.source, output.sink, password, {
        randomBytes: (n) => getRandomBytes(n),
      });
    } finally {
      input.close();
      output.close();
    }
  } catch (e) {
    removeIfExists(out);
    throw e;
  } finally {
    removeIfExists(staging);
    removeIfExists(zipFile);
  }

  await setSetting(db, 'last_backup_at', nowIso());
  return out;
}

export class RestoreError extends Error {}

/** Names under a folder, a few levels deep, folders marked with a trailing slash. */
function listTree(dir: Directory, depth = 2, prefix = ''): string[] {
  const out: string[] = [];
  try {
    for (const e of dir.list()) {
      const isDir = e instanceof Directory;
      out.push(`${prefix}${e.name}${isDir ? '/' : ''}`);
      if (isDir && depth > 0) out.push(...listTree(e, depth - 1, `${prefix}${e.name}/`));
    }
  } catch {
    // an unreadable folder is just reported as empty
  }
  return out;
}

/**
 * On Android the zip library adds the CONTENTS of a folder, not the folder, so an archive made
 * from [manifest, db folder, files folder] holds myhealth.db and documents/… at its top level
 * instead of db/ and files/. Everything at the top that is not the manifest or the database
 * is gathered into files/ so the stored paths resolve again.
 */
async function gatherFiles(root: Directory): Promise<void> {
  const keep = new Set([MANIFEST_NAME, 'db', FILES_DIR_NAME, DB_NAME, `${DB_NAME}-wal`, `${DB_NAME}-shm`]);
  const loose = root.list().filter((entry) => !keep.has(entry.name));
  if (loose.length === 0) return;
  const files = new Directory(root, FILES_DIR_NAME);
  if (!files.exists) files.create({ intermediates: true });
  for (const entry of loose) await entry.move(files);
}

/** The first file with this name at or below a folder, searched a few levels deep. */
function findFile(dir: Directory, name: string, depth = 3): File | null {
  try {
    for (const e of dir.list()) {
      if (e instanceof File && e.name === name) return e;
    }
    if (depth > 0) {
      for (const e of dir.list()) {
        if (e instanceof Directory) {
          const hit = findFile(e, name, depth - 1);
          if (hit) return hit;
        }
      }
    }
  } catch {
    // nothing readable here
  }
  return null;
}

/**
 * Replaces ALL local data with the contents of a backup. The current database and files are set
 * aside first and put back if anything fails part-way.
 */
export async function restoreBackup(
  backup: File,
  password: string,
  onStep: (s: BackupStep) => void = () => undefined,
): Promise<BackupManifest> {
  const zipFile = new File(Paths.cache, 'mhl-restore.zip');
  removeIfExists(zipFile);
  let staging: Directory | null = null;

  try {
    onStep('decrypt');
    await nextTick();
    const input = handleSource(backup);
    const output = handleSink(zipFile);
    try {
      await decryptStream(input.source, output.sink, password);
    } finally {
      input.close();
      output.close();
    }

    onStep('extract');
    staging = freshDir('mhl-restore');
    await unzip(plain(zipFile.uri), plain(staging.uri));

    // The archive normally unpacks flat, but one that unpacked inside a folder is still fine.
    const manifestFile = findFile(staging, MANIFEST_NAME);
    const root = manifestFile ? manifestFile.parentDirectory : staging;
    const stagedDb = findFile(new Directory(root, 'db'), DB_NAME) ?? findFile(root, DB_NAME);
    if (!manifestFile || !stagedDb) {
      const found = listTree(staging).slice(0, 14).join(', ') || 'nothing';
      throw new RestoreError(
        `This backup does not contain the expected data. Missing ${[
          manifestFile ? null : MANIFEST_NAME,
          stagedDb ? null : DB_NAME,
        ]
          .filter(Boolean)
          .join(' and ')}. Unpacked: ${found} (archive ${zipFile.size} bytes).`,
      );
    }
    const manifest = JSON.parse(await manifestFile.text()) as BackupManifest;
    if (
      manifest.app !== 'myhealth-locker' ||
      manifest.format !== 1 ||
      !/^[0-9a-f]{64}$/.test(manifest.dbKey)
    ) {
      throw new RestoreError('This backup was made by an unsupported version.');
    }

    await gatherFiles(root);

    onStep('replace');
    await swapInData(root, stagedDb, manifest);
    return manifest;
  } finally {
    removeIfExists(zipFile);
    if (staging) removeIfExists(staging);
  }
}

/** Restore from an already-unpacked staging folder (db/ + files/), used by the cloud restore. */
export async function restoreFromStaging(
  staging: Directory,
  manifest: BackupManifest,
): Promise<void> {
  const stagedDb = new File(new Directory(staging, 'db'), DB_NAME);
  if (!stagedDb.exists) throw new RestoreError('The backup does not contain a database.');
  await swapInData(staging, stagedDb, manifest);
}

export const freshStagingDir = (name: string): Directory => freshDir(name);

/**
 * Swap database + files with rollback. The caller must re-open the database afterwards.
 *
 * expo-file-system's move() changes the object it is called on to point at the new location, so
 * a File or Directory is never used again after it has been moved: every step builds its own
 * from the path. (Reusing the moved objects made the restore copy the backup into the temporary
 * "aside" folder, which was then deleted, and left an empty database behind.)
 */
async function swapInData(
  staging: Directory,
  stagedDb: File,
  manifest: BackupManifest,
): Promise<void> {
  pauseOrphanCleanup();
  await closeDb();

  const dbUri = `${databaseDirectoryUri()}/${DB_NAME}`;
  const liveDbUris = [dbUri, `${dbUri}-wal`, `${dbUri}-shm`];
  const nameOf = (uri: string): string => uri.slice(uri.lastIndexOf('/') + 1);
  const liveFilesUri = filesRoot().uri;
  const aside = freshDir('mhl-aside');
  const savedKey = await getOrCreateDbKey();

  try {
    // 1. set the current data aside
    for (const uri of liveDbUris) {
      const file = new File(uri);
      if (file.exists) await file.move(new File(aside, nameOf(uri)));
    }
    const liveFiles = new Directory(liveFilesUri);
    if (liveFiles.exists) await liveFiles.move(new Directory(aside, FILES_DIR_NAME));

    // 2. move the restored data in. A screen still open on this one can re-open the database
    // the moment it is closed, leaving an empty file where the copy is going, so each attempt
    // closes it again and clears whatever is in the way.
    for (let attempt = 1; ; attempt++) {
      await closeDb();
      for (const uri of liveDbUris) removeIfExists(new File(uri));
      try {
        await stagedDb.copy(new File(dbUri));
        break;
      } catch (e) {
        if (attempt >= 4) throw e;
        await nextTick();
      }
    }
    removeIfExists(new Directory(liveFilesUri));
    const restoredFiles = new Directory(staging, FILES_DIR_NAME);
    if (restoredFiles.exists) await restoredFiles.move(new Directory(liveFilesUri));
    else new Directory(liveFilesUri).create({ intermediates: true });
    await setDbKey(manifest.dbKey);
  } catch (e) {
    // roll back to what we had
    await closeDb();
    for (const uri of liveDbUris) removeIfExists(new File(uri));
    removeIfExists(new Directory(liveFilesUri));
    for (const uri of liveDbUris) {
      const saved = new File(aside, nameOf(uri));
      if (saved.exists) await saved.move(new File(uri));
    }
    const asideFiles = new Directory(aside, FILES_DIR_NAME);
    if (asideFiles.exists) await asideFiles.move(new Directory(liveFilesUri));
    await setDbKey(savedKey);
    throw e;
  } finally {
    removeIfExists(aside);
  }
}

/**
 * A files folder that ended up inside the files folder (files/files/…) is unwrapped, so every
 * stored path resolves again. Moving a folder onto one that already exists puts it inside.
 */
async function unnestFiles(): Promise<void> {
  const root = filesRoot();
  const nested = new Directory(root, FILES_DIR_NAME);
  if (!nested.exists) return;
  for (const entry of nested.list()) {
    try {
      await entry.move(new Directory(root.uri));
    } catch {
      // already there: leave it
    }
  }
  removeIfExists(new Directory(root, FILES_DIR_NAME));
}

export interface RestoredFilesReport {
  documents: number;
  found: number;
  /** What is on disk under the files folder, a couple of levels deep. */
  layout: string[];
}

/** After a restore: how many of the stored papers have their file on this phone. */
export async function checkRestoredFiles(db: Db): Promise<RestoredFilesReport> {
  const count = async (): Promise<{ documents: number; found: number }> => {
    const rows = await db.all<{ file_path: string }>(
      sql`SELECT file_path FROM documents WHERE deleted_at IS NULL`,
    );
    let found = 0;
    for (const r of rows) if (new File(filesRoot(), r.file_path).exists) found++;
    return { documents: rows.length, found };
  };
  let c = await count();
  if (c.found < c.documents) {
    await unnestFiles();
    c = await count();
  }
  return { ...c, layout: listTree(filesRoot(), 2).slice(0, 8) };
}

// ---------------------------------------------------------------- backup reminders

export const BACKUP_NUDGE_DAYS = 30;

/** Days since the last backup, or null when there never was one. */
export function daysSinceBackup(lastIso: string, now: Date = new Date()): number | null {
  if (!lastIso) return null;
  const t = Date.parse(lastIso);
  if (Number.isNaN(t)) return null;
  return Math.floor((now.getTime() - t) / 86_400_000);
}

/** Nudge when there is data to lose and the last backup is missing or older than 30 days. */
export function shouldNudgeBackup(
  lastIso: string,
  visitCount: number,
  now: Date = new Date(),
): boolean {
  if (visitCount === 0) return false;
  const days = daysSinceBackup(lastIso, now);
  return days === null || days > BACKUP_NUDGE_DAYS;
}

export async function getLastBackupAt(db: Db): Promise<string> {
  return getSetting(db, 'last_backup_at');
}
