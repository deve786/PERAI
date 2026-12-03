import { drizzle, type ExpoSQLiteDatabase } from 'drizzle-orm/expo-sqlite';
import { migrate } from 'drizzle-orm/expo-sqlite/migrator';
import {
  defaultDatabaseDirectory,
  deleteDatabaseSync,
  openDatabaseSync,
  type SQLiteDatabase,
} from 'expo-sqlite';

import { getOrCreateDbKey } from '@cv/features/security/dbKey';

import migrations from './migrations/migrations';
import * as schema from './schema';

export const DB_NAME = 'myhealth.db';

export type Db = ExpoSQLiteDatabase<typeof schema> & { $client: SQLiteDatabase };

let dbPromise: Promise<Db> | null = null;

/** Opens the SQLCipher database, keys it, verifies the key, and runs pending migrations. */
async function openEncrypted(): Promise<Db> {
  const key = await getOrCreateDbKey();
  const sqlite = openDatabaseSync(DB_NAME, { enableChangeListener: true });

  // Raw-key form: the 256-bit key is used directly, skipping SQLCipher's KDF.
  sqlite.execSync(`PRAGMA key = "x'${key}'";`);
  try {
    sqlite.execSync('SELECT count(*) FROM sqlite_master;');
  } catch (e) {
    sqlite.closeSync();
    throw new Error('Could not unlock the database (wrong or missing key).', { cause: e });
  }
  sqlite.execSync('PRAGMA journal_mode = WAL;');
  sqlite.execSync('PRAGMA foreign_keys = ON;');

  const db = drizzle(sqlite, { schema }) as Db;
  await migrate(db, migrations);
  return db;
}

/** Singleton accessor. Safe to call from anywhere after (or while) the app boots. */
export function getDb(): Promise<Db> {
  dbPromise ??= openEncrypted().catch((e) => {
    dbPromise = null;
    throw e;
  });
  return dbPromise;
}

/** Closes and deletes the database file (used by restore and "clear all data"). */
export async function destroyDb(): Promise<void> {
  if (dbPromise) {
    const db = await dbPromise.catch(() => null);
    db?.$client.closeSync();
    dbPromise = null;
  }
  deleteDatabaseSync(DB_NAME);
}

/** Closes the connection without deleting anything (restore swaps the file next). */
export async function closeDb(): Promise<void> {
  if (!dbPromise) return;
  const db = await dbPromise.catch(() => null);
  db?.$client.closeSync();
  dbPromise = null;
}

/** file:// URI of the SQLite directory holding the database files. */
export function databaseDirectoryUri(): string {
  const dir = String(defaultDatabaseDirectory).replace(/\/$/, '');
  return dir.startsWith('file://') ? dir : `file://${dir}`;
}
