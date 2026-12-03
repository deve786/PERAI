import { and, eq, inArray, isNull, notInArray } from 'drizzle-orm';

import type { Db } from '@cv/db/client';
import {
  aiExtractions,
  aiJobs,
  documents,
  profiles,
  visits,
  type AiJob,
  type DocumentRow,
} from '@cv/db/schema';
import { newId, nowIso } from '@cv/lib/ids';

import { getSetting } from '../settings/queries';
import { AUTO_READ_TYPES } from './jobPlan';

export async function aiEnabled(db: Db): Promise<boolean> {
  return (await getSetting(db, 'ai_enabled')) === 'true';
}

/** Creates a pending job unless the document already has a live one. */
export async function enqueueJob(db: Db, documentId: string): Promise<void> {
  const existing = await db
    .select({ id: aiJobs.id })
    .from(aiJobs)
    .where(
      and(
        eq(aiJobs.documentId, documentId),
        isNull(aiJobs.deletedAt),
        inArray(aiJobs.status, ['pending', 'processing', 'done']),
      ),
    )
    .get();
  if (existing) return;
  const now = nowIso();
  await db
    .insert(aiJobs)
    .values({ id: newId(), createdAt: now, updatedAt: now, documentId, status: 'pending' });
}

/** After a visit is saved: queue its (auto-readable) documents when smart reading is on. */
export async function enqueueVisitDocuments(db: Db, visitId: string): Promise<void> {
  if (!(await aiEnabled(db))) return;
  const docs = await db
    .select({ id: documents.id })
    .from(documents)
    .where(
      and(
        eq(documents.visitId, visitId),
        isNull(documents.deletedAt),
        inArray(documents.type, [...AUTO_READ_TYPES]),
      ),
    );
  for (const d of docs) await enqueueJob(db, d.id);
}

export async function retryJob(db: Db, jobId: string): Promise<void> {
  await db
    .update(aiJobs)
    .set({ status: 'pending', attempts: 0, lastError: null, updatedAt: nowIso() })
    .where(eq(aiJobs.id, jobId));
}

export async function cancelJob(db: Db, jobId: string): Promise<void> {
  await db
    .update(aiJobs)
    .set({ status: 'cancelled', updatedAt: nowIso(), finishedAt: nowIso() })
    .where(eq(aiJobs.id, jobId));
}

export interface JobWithDoc {
  job: AiJob;
  doc: DocumentRow;
  profileName: string;
  profileId: string;
}

/** Jobs that are done but whose result the user has not confirmed yet. */
export async function listReadyJobs(db: Db): Promise<JobWithDoc[]> {
  const confirmed = (await db.select({ id: aiExtractions.documentId }).from(aiExtractions)).map(
    (r) => r.id,
  );
  const rows = await db
    .select({ job: aiJobs, doc: documents, profileName: profiles.name, profileId: profiles.id })
    .from(aiJobs)
    .innerJoin(documents, eq(documents.id, aiJobs.documentId))
    .innerJoin(visits, eq(visits.id, documents.visitId))
    .innerJoin(profiles, eq(profiles.id, visits.profileId))
    .where(
      and(
        eq(aiJobs.status, 'done'),
        isNull(aiJobs.deletedAt),
        isNull(documents.deletedAt),
        confirmed.length ? notInArray(documents.id, confirmed) : undefined,
      ),
    );
  return rows;
}

export async function getJobWithDoc(db: Db, jobId: string): Promise<JobWithDoc | null> {
  const row = await db
    .select({ job: aiJobs, doc: documents, profileName: profiles.name, profileId: profiles.id })
    .from(aiJobs)
    .innerJoin(documents, eq(documents.id, aiJobs.documentId))
    .innerJoin(visits, eq(visits.id, documents.visitId))
    .innerJoin(profiles, eq(profiles.id, visits.profileId))
    .where(eq(aiJobs.id, jobId))
    .get();
  return row ?? null;
}

/** Latest job per document of a visit, with whether the result was already confirmed. */
export async function jobsForVisit(
  db: Db,
  visitId: string,
): Promise<Map<string, { job: AiJob; reviewed: boolean }>> {
  const rows = await db
    .select({ job: aiJobs })
    .from(aiJobs)
    .innerJoin(documents, eq(documents.id, aiJobs.documentId))
    .where(and(eq(documents.visitId, visitId), isNull(aiJobs.deletedAt)));
  const confirmed = new Set(
    (await db.select({ id: aiExtractions.documentId }).from(aiExtractions)).map((r) => r.id),
  );
  const out = new Map<string, { job: AiJob; reviewed: boolean }>();
  for (const { job } of rows.sort((a, b) => a.job.createdAt.localeCompare(b.job.createdAt))) {
    out.set(job.documentId, { job, reviewed: confirmed.has(job.documentId) });
  }
  return out;
}

/** Documents of the readable types that have no job yet (for "Read my old documents"). */
export async function unreadDocumentIds(db: Db): Promise<string[]> {
  const withJob = (await db.select({ id: aiJobs.documentId }).from(aiJobs)).map((r) => r.id);
  const rows = await db
    .select({ id: documents.id })
    .from(documents)
    .where(
      and(
        isNull(documents.deletedAt),
        inArray(documents.type, [...AUTO_READ_TYPES]),
        withJob.length ? notInArray(documents.id, withJob) : undefined,
      ),
    );
  return rows.map((r) => r.id);
}

export async function queueOldDocuments(db: Db): Promise<number> {
  const ids = await unreadDocumentIds(db);
  for (const id of ids) await enqueueJob(db, id);
  return ids.length;
}
