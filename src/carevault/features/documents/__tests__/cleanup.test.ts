import { planOrphanCleanup, type DiskFile, type DocRef } from '../cleanupPlan';

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 10, 17);
const old = NOW - 10 * DAY;
const iso = (daysAgo: number) => new Date(NOW - daysAgo * DAY).toISOString();

const file = (path: string, modifiedAt = old): DiskFile => ({ path, modifiedAt });
const doc = (
  filePath: string,
  deletedAt: string | null = null,
  thumbnailPath: string | null = null,
): DocRef => ({
  filePath,
  thumbnailPath,
  deletedAt,
});

describe('planOrphanCleanup', () => {
  it('keeps files (and thumbnails) referenced by live documents', () => {
    const files = [file('documents/v1/a.jpg'), file('thumbs/a.jpg')];
    expect(
      planOrphanCleanup(files, [doc('documents/v1/a.jpg', null, 'thumbs/a.jpg')], NOW),
    ).toEqual([]);
  });

  it('removes files that no document refers to', () => {
    expect(planOrphanCleanup([file('documents/v9/ghost.jpg')], [], NOW)).toEqual([
      'documents/v9/ghost.jpg',
    ]);
  });

  it('keeps files of recently deleted documents so Undo still works', () => {
    const docs = [doc('documents/v1/a.jpg', iso(3))];
    expect(planOrphanCleanup([file('documents/v1/a.jpg')], docs, NOW)).toEqual([]);
  });

  it('removes files of documents deleted more than 14 days ago', () => {
    const docs = [doc('documents/v1/a.jpg', iso(30))];
    expect(planOrphanCleanup([file('documents/v1/a.jpg')], docs, NOW)).toEqual([
      'documents/v1/a.jpg',
    ]);
  });

  it('never touches brand-new files (a save may still be writing its rows)', () => {
    expect(planOrphanCleanup([file('documents/v2/new.jpg', NOW - 1000)], [], NOW)).toEqual([]);
  });

  it('keeps a file shared by a live and a long-deleted document', () => {
    const docs = [doc('documents/shared.jpg', iso(60)), doc('documents/shared.jpg', null)];
    expect(planOrphanCleanup([file('documents/shared.jpg')], docs, NOW)).toEqual([]);
  });
});
