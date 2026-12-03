import { and, asc, eq, isNull, max } from 'drizzle-orm';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import type { Db } from '@cv/db/client';
import { documents, type DocumentRow, type DocumentType } from '@cv/db/schema';
import { fileFromRelative } from '@cv/lib/files';
import { newId, nowIso } from '@cv/lib/ids';

import { reindexVisit } from '../search/indexer';
import { defaultDocType } from '../visits/schema';
import type { PickedFile } from './pickers';
import { removeStoredFiles, storeDocument, writeBytesPublic, type StoredFile } from './storage';

export async function getDocument(db: Db, id: string): Promise<DocumentRow | undefined> {
  return db
    .select()
    .from(documents)
    .where(and(eq(documents.id, id), isNull(documents.deletedAt)))
    .get();
}

export async function listVisitDocuments(db: Db, visitId: string): Promise<DocumentRow[]> {
  return db
    .select()
    .from(documents)
    .where(and(eq(documents.visitId, visitId), isNull(documents.deletedAt)))
    .orderBy(asc(documents.pageOrder), asc(documents.createdAt));
}

export async function updateDocumentType(db: Db, id: string, type: DocumentType): Promise<void> {
  await db.update(documents).set({ type, updatedAt: nowIso() }).where(eq(documents.id, id));
}

export async function saveDocumentOcr(db: Db, id: string, ocrText: string): Promise<void> {
  const doc = await getDocument(db, id);
  if (!doc) return;
  await db.transaction(async (tx) => {
    await tx.update(documents).set({ ocrText, updatedAt: nowIso() }).where(eq(documents.id, id));
    await reindexVisit(tx, doc.visitId);
  });
}

export async function deleteDocument(db: Db, id: string): Promise<void> {
  const doc = await getDocument(db, id);
  if (!doc) return;
  const now = nowIso();
  await db.transaction(async (tx) => {
    await tx.update(documents).set({ deletedAt: now, updatedAt: now }).where(eq(documents.id, id));
    await reindexVisit(tx, doc.visitId);
  });
}

/** Stores freshly picked files on an existing visit (appended after current pages). */
export async function addDocumentsToVisit(
  db: Db,
  visitId: string,
  profileId: string,
  files: PickedFile[],
): Promise<void> {
  if (files.length === 0) return;
  const existing = await listVisitDocuments(db, visitId);
  const stored: (PickedFile & { file: StoredFile })[] = [];
  try {
    for (const f of files)
      stored.push({ ...f, file: await storeDocument(f.uri, f.mimeType, visitId) });
    const now = nowIso();
    await db.transaction(async (tx) => {
      const top = await tx
        .select({ n: max(documents.pageOrder) })
        .from(documents)
        .where(eq(documents.visitId, visitId))
        .get();
      let order = (top?.n ?? -1) + 1;
      const types = [...existing];
      for (const s of stored) {
        const type = defaultDocType(types);
        types.push({ type } as DocumentRow);
        await tx.insert(documents).values({
          id: newId(),
          createdAt: now,
          updatedAt: now,
          visitId,
          profileId,
          type,
          filePath: s.file.filePath,
          thumbnailPath: s.file.thumbnailPath,
          mimeType: s.file.mimeType,
          fileSize: s.file.fileSize,
          width: s.file.width,
          height: s.file.height,
          pageOrder: order++,
        });
      }
      await reindexVisit(tx, visitId);
    });
  } catch (e) {
    removeStoredFiles(stored.flatMap((s) => [s.file.filePath, s.file.thumbnailPath]));
    throw e;
  }
}

/** Rotates an image 90° clockwise in place (file, thumbnail and stored dimensions). */
export async function rotateDocument(db: Db, id: string): Promise<void> {
  const doc = await getDocument(db, id);
  if (!doc || doc.mimeType === 'application/pdf') return;
  const rotate = async (relative: string) => {
    const src = fileFromRelative(relative);
    const ref = await ImageManipulator.manipulate(src.uri).rotate(90).renderAsync();
    const saved = await ref.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
    writeBytesPublic(relative, saved.uri);
    return { width: saved.width, height: saved.height };
  };
  const dims = await rotate(doc.filePath);
  if (doc.thumbnailPath) await rotate(doc.thumbnailPath);
  await db
    .update(documents)
    .set({ width: dims.width, height: dims.height, updatedAt: nowIso() })
    .where(eq(documents.id, id));
}
