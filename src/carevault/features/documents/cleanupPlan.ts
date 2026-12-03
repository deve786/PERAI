export interface DiskFile {
  /** Path relative to the files root, e.g. "documents/<visit>/<id>.jpg". */
  path: string;
  /** Last modified, epoch ms. */
  modifiedAt: number;
}

export interface DocRef {
  filePath: string;
  thumbnailPath: string | null;
  deletedAt: string | null;
}

const DAY = 86_400_000;
/** Soft-deleted items keep their files this long so "Undo" and sync stay possible. */
export const DELETED_GRACE_DAYS = 14;
/** Files newer than this are never touched (a save may still be writing its rows). */
export const FRESH_FILE_DAYS = 1;

/**
 * Decides which stored files can be removed:
 *  - referenced by a live document → keep;
 *  - referenced only by documents soft-deleted more than 14 days ago → delete;
 *  - not referenced by any document at all (orphan) and older than a day → delete.
 */
export function planOrphanCleanup(files: DiskFile[], docs: DocRef[], now: number): string[] {
  const live = new Set<string>();
  const recentlyDeleted = new Set<string>();

  for (const d of docs) {
    for (const p of [d.filePath, d.thumbnailPath]) {
      if (!p) continue;
      if (!d.deletedAt) live.add(p);
      else if (now - Date.parse(d.deletedAt) < DELETED_GRACE_DAYS * DAY) recentlyDeleted.add(p);
    }
  }

  return files
    .filter((f) => {
      if (live.has(f.path) || recentlyDeleted.has(f.path)) return false;
      if (now - f.modifiedAt < FRESH_FILE_DAYS * DAY) return false;
      return true; // orphan, or only referenced by long-deleted documents
    })
    .map((f) => f.path);
}
