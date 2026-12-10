import { Directory } from 'expo-file-system';

import type { Db } from '@cv/db/client';
import { documents } from '@cv/db/schema';
import { fileFromRelative, filesRoot } from '@cv/lib/files';
import { nowIso } from '@cv/lib/ids';

import { getSetting, setSetting } from '../settings/queries';
import { planOrphanCleanup, type DiskFile } from './cleanupPlan';

function walk(dir: Directory, base: string, out: DiskFile[]): void {
  for (const entry of dir.list()) {
    const rel = base ? `${base}/${entry.name}` : entry.name;
    if (entry instanceof Directory) walk(entry, rel, out);
    else out.push({ path: rel, modifiedAt: entry.info().modificationTime ?? Date.now() });
  }
}

/** Removes stored files nothing refers to any more. Returns how many were deleted. */
export async function cleanupOrphanFiles(db: Db): Promise<number> {
  const onDisk: DiskFile[] = [];
  walk(filesRoot(), '', onDisk);
  const rows = await db
    .select({
      filePath: documents.filePath,
      thumbnailPath: documents.thumbnailPath,
      deletedAt: documents.deletedAt,
    })
    .from(documents);

  let removed = 0;
  for (const rel of planOrphanCleanup(onDisk, rows, Date.now())) {
    try {
      const file = fileFromRelative(rel);
      if (file.exists) {
        file.delete();
        removed++;
      }
    } catch {
      // leave it for the next run
    }
  }
  return removed;
}

let pausedUntil = 0;

/** Holds the cleanup off for a while — a restore has just put files in place and nothing has read them yet. */
export function pauseOrphanCleanup(ms = 15 * 60_000): void {
  pausedUntil = Date.now() + ms;
}

/** Runs the cleanup at most once a day (called when the app opens). */
export async function cleanupOrphanFilesDaily(db: Db): Promise<void> {
  if (Date.now() < pausedUntil) return;
  const last = await getSetting(db, 'last_cleanup_at');
  if (last && Date.now() - Date.parse(last) < 86_400_000) return;
  await cleanupOrphanFiles(db);
  await setSetting(db, 'last_cleanup_at', nowIso());
}
