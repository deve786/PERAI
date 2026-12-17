import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';

import type { Db } from '@cv/db/client';
import { documents, expenses, tags, visitTags, visits } from '@cv/db/schema';
import { newId, nowIso } from '@cv/lib/ids';

import { storeDocument, removeStoredFiles, uriFor, type StoredFile } from '../documents/storage';
import { syncVisitReminders } from '../reminders/sync';
import { rescheduleDoseNotifications } from '../medicines/doseNotifications';
import { insertMedicineDrafts } from '../medicines/queries';
import { reindexVisit, removeFromIndex } from '../search/indexer';
import type { DocDraft, VisitFormValues } from './schema';

const orNull = (s: string): string | null => (s.trim() ? s.trim() : null);

/**
 * Creates or updates a visit with its documents, expenses and tags in ONE transaction, copies new
 * files into private storage first (removing them again if the transaction fails), refreshes
 * the search index and reschedules follow-up reminders. Returns the visit id.
 */
export async function saveVisit(
  db: Db,
  values: VisitFormValues,
  existingId?: string,
): Promise<string> {
  const visitId = existingId ?? newId();
  const now = nowIso();

  const stored = new Map<string, StoredFile>();
  try {
    for (const d of values.docs) {
      if (!d.existingId) stored.set(d.key, await storeDocument(d.uri, d.mimeType, visitId));
    }

    await db.transaction(async (tx) => {
      const base = {
        profileId: values.profileId,
        hospitalId: values.hospitalId,
        doctorId: values.doctorId,
        opNumber: orNull(values.opNumber),
        visitDate: values.visitDate,
        department: orNull(values.department),
        visitType: values.visitType,
        reason: orNull(values.reason),
        diagnosis: orNull(values.diagnosis),
        notes: orNull(values.notes),
        followUpDate: values.followUpDate,
        updatedAt: now,
      };
      if (existingId) {
        await tx.update(visits).set(base).where(eq(visits.id, existingId));
      } else {
        await tx
          .insert(visits)
          .values({ id: visitId, createdAt: now, parentVisitId: values.parentVisitId, ...base });
        if (values.parentVisitId) {
          // The follow-up has happened: stop reminding about the earlier visit.
          await tx
            .update(visits)
            .set({ followUpDate: null, updatedAt: now })
            .where(eq(visits.id, values.parentVisitId));
        }
      }

      await writeDocuments(tx, visitId, values, stored, now);
      await writeExpenses(tx, visitId, values, now);
      await writeTags(tx, visitId, values.tags, now);
      // Medicines read from the paper (or added by hand); ones already saved are managed on the visit.
      const newMedicines = values.medicines.filter((m) => !m.id);
      if (newMedicines.length > 0) {
        await insertMedicineDrafts(tx, newMedicines, {
          profileId: values.profileId,
          visitId,
          documentId: null,
        });
      }
      await reindexVisit(tx, visitId);
    });
  } catch (e) {
    removeStoredFiles([...stored.values()].flatMap((s) => [s.filePath, s.thumbnailPath]));
    throw e;
  }

  await syncVisitReminders(db, visitId);
  if (values.medicines.some((m) => !m.id)) await rescheduleDoseNotifications(db);
  if (!existingId && values.parentVisitId) await syncVisitReminders(db, values.parentVisitId);
  return visitId;
}

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

async function writeDocuments(
  tx: Tx,
  visitId: string,
  values: VisitFormValues,
  stored: Map<string, StoredFile>,
  now: string,
): Promise<void> {
  const keptIds = values.docs.map((d) => d.existingId).filter((id): id is string => !!id);
  // Documents removed in the form are soft-deleted (files are purged by orphan cleanup).
  const current = await tx
    .select({ id: documents.id })
    .from(documents)
    .where(and(eq(documents.visitId, visitId), isNull(documents.deletedAt)));
  const removed = current.map((c) => c.id).filter((id) => !keptIds.includes(id));
  if (removed.length) {
    await tx
      .update(documents)
      .set({ deletedAt: now, updatedAt: now })
      .where(inArray(documents.id, removed));
  }

  for (const [order, d] of values.docs.entries()) {
    if (d.existingId) {
      await tx
        .update(documents)
        .set({
          type: d.type,
          pageOrder: order,
          ocrText: d.ocrText,
          profileId: values.profileId,
          updatedAt: now,
        })
        .where(eq(documents.id, d.existingId));
      continue;
    }
    const file = stored.get(d.key);
    if (!file) continue;
    await tx.insert(documents).values({
      id: newId(),
      createdAt: now,
      updatedAt: now,
      visitId,
      profileId: values.profileId,
      type: d.type,
      filePath: file.filePath,
      thumbnailPath: file.thumbnailPath,
      mimeType: file.mimeType,
      fileSize: file.fileSize,
      width: file.width,
      height: file.height,
      pageOrder: order,
      ocrText: d.ocrText,
    });
  }
}

async function writeExpenses(
  tx: Tx,
  visitId: string,
  values: VisitFormValues,
  now: string,
): Promise<void> {
  await tx
    .update(expenses)
    .set({ deletedAt: now, updatedAt: now })
    .where(and(eq(expenses.visitId, visitId), isNull(expenses.deletedAt)));
  const rows = values.expenses.filter(
    (e): e is typeof e & { amount: number } => e.amount !== null && e.amount > 0,
  );
  if (rows.length === 0) return;
  await tx.insert(expenses).values(
    rows.map((e) => ({
      id: newId(),
      createdAt: now,
      updatedAt: now,
      visitId,
      profileId: values.profileId,
      category: e.category,
      amount: e.amount,
      paidOn: values.visitDate,
    })),
  );
}

async function writeTags(tx: Tx, visitId: string, names: string[], now: string): Promise<void> {
  const wanted = [...new Map(names.map((n) => [n.trim().toLowerCase(), n.trim()])).values()];
  const ids: string[] = [];
  for (const name of wanted) {
    const found = await tx
      .select({ id: tags.id })
      .from(tags)
      .where(and(sql`lower(${tags.name}) = ${name.toLowerCase()}`, isNull(tags.deletedAt)))
      .get();
    if (found) {
      ids.push(found.id);
    } else {
      const id = newId();
      await tx.insert(tags).values({ id, createdAt: now, updatedAt: now, name });
      ids.push(id);
    }
  }

  await tx
    .update(visitTags)
    .set({ deletedAt: now, updatedAt: now })
    .where(and(eq(visitTags.visitId, visitId), isNull(visitTags.deletedAt)));
  for (const tagId of ids) {
    await tx
      .insert(visitTags)
      .values({ visitId, tagId, createdAt: now, updatedAt: now })
      .onConflictDoUpdate({
        target: [visitTags.visitId, visitTags.tagId],
        set: { deletedAt: null, updatedAt: now },
      });
  }
}

/** Soft-deletes a visit with its documents and expenses and drops it from search. */
export async function softDeleteVisit(db: Db, visitId: string): Promise<void> {
  const now = nowIso();
  await db.transaction(async (tx) => {
    await tx.update(visits).set({ deletedAt: now, updatedAt: now }).where(eq(visits.id, visitId));
    await tx
      .update(documents)
      .set({ deletedAt: now, updatedAt: now })
      .where(and(eq(documents.visitId, visitId), isNull(documents.deletedAt)));
    await tx
      .update(expenses)
      .set({ deletedAt: now, updatedAt: now })
      .where(and(eq(expenses.visitId, visitId), isNull(expenses.deletedAt)));
    await removeFromIndex(tx, visitId);
  });
  await syncVisitReminders(db, visitId);
}

/** Undo for soft delete: restores the visit and everything deleted with it (same instant). */
export async function restoreVisit(db: Db, visitId: string): Promise<void> {
  const row = await db.select().from(visits).where(eq(visits.id, visitId)).get();
  if (!row?.deletedAt) return;
  const at = row.deletedAt;
  const now = nowIso();
  await db.transaction(async (tx) => {
    await tx.update(visits).set({ deletedAt: null, updatedAt: now }).where(eq(visits.id, visitId));
    await tx
      .update(documents)
      .set({ deletedAt: null, updatedAt: now })
      .where(and(eq(documents.visitId, visitId), eq(documents.deletedAt, at)));
    await tx
      .update(expenses)
      .set({ deletedAt: null, updatedAt: now })
      .where(and(eq(expenses.visitId, visitId), eq(expenses.deletedAt, at)));
    await reindexVisit(tx, visitId);
  });
  await syncVisitReminders(db, visitId);
}

/** Loads a visit into form shape for editing. */
export async function getVisitFormValues(db: Db, visitId: string): Promise<VisitFormValues | null> {
  const v = await db
    .select()
    .from(visits)
    .where(and(eq(visits.id, visitId), isNull(visits.deletedAt)))
    .get();
  if (!v) return null;
  const [docs, exps, tagRows] = await Promise.all([
    db
      .select()
      .from(documents)
      .where(and(eq(documents.visitId, visitId), isNull(documents.deletedAt)))
      .orderBy(asc(documents.pageOrder)),
    db
      .select()
      .from(expenses)
      .where(and(eq(expenses.visitId, visitId), isNull(expenses.deletedAt)))
      .orderBy(asc(expenses.createdAt)),
    db
      .select({ name: tags.name })
      .from(visitTags)
      .innerJoin(tags, eq(tags.id, visitTags.tagId))
      .where(
        and(eq(visitTags.visitId, visitId), isNull(visitTags.deletedAt), isNull(tags.deletedAt)),
      ),
  ]);
  return {
    profileId: v.profileId,
    visitDate: v.visitDate,
    hospitalId: v.hospitalId,
    doctorId: v.doctorId,
    opNumber: v.opNumber ?? '',
    department: v.department ?? '',
    visitType: v.visitType,
    reason: v.reason ?? '',
    diagnosis: v.diagnosis ?? '',
    notes: v.notes ?? '',
    followUpDate: v.followUpDate,
    docs: docs.map(
      (d): DocDraft => ({
        key: d.id,
        existingId: d.id,
        uri: uriFor(d.thumbnailPath ?? d.filePath),
        mimeType: d.mimeType,
        type: d.type,
        ocrText: d.ocrText,
      }),
    ),
    expenses: exps.map((e) => ({ key: e.id, category: e.category, amount: e.amount })),
    tags: tagRows.map((t) => t.name),
    medicines: [],
    parentVisitId: v.parentVisitId,
  };
}

export async function listTagNames(db: Db): Promise<string[]> {
  const rows = await db
    .select({ name: tags.name })
    .from(tags)
    .where(isNull(tags.deletedAt))
    .orderBy(asc(tags.name));
  return rows.map((r) => r.name);
}
