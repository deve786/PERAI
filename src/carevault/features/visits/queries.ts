import { and, desc, eq, gte, inArray, isNull, lte, sql, type SQL } from 'drizzle-orm';

import type { Db } from '@cv/db/client';
import { doctors, documents, hospitals, visits, type DocumentType } from '@cv/db/schema';

import type { DocCounts, VisitFilters, VisitListItem } from './types';

/** Visits for lists, newest first, with joined names and document counts. */
export async function listVisits(db: Db, f: VisitFilters = {}): Promise<VisitListItem[]> {
  const conds: (SQL | undefined)[] = [isNull(visits.deletedAt)];
  if (f.ids) conds.push(inArray(visits.id, f.ids));
  if (f.profileId) conds.push(eq(visits.profileId, f.profileId));
  if (f.hospitalId) conds.push(eq(visits.hospitalId, f.hospitalId));
  if (f.doctorId) conds.push(eq(visits.doctorId, f.doctorId));
  if (f.dateFrom) conds.push(gte(visits.visitDate, f.dateFrom));
  if (f.dateTo) conds.push(lte(visits.visitDate, f.dateTo));
  if (f.followUpFrom) conds.push(gte(visits.followUpDate, f.followUpFrom));
  if (f.followUpTo) conds.push(lte(visits.followUpDate, f.followUpTo));
  if (f.docType) {
    conds.push(sql`EXISTS (SELECT 1 FROM documents d WHERE d.visit_id = ${visits.id}
      AND d.type = ${f.docType} AND d.deleted_at IS NULL)`);
  }
  if (f.tagId) {
    conds.push(sql`EXISTS (SELECT 1 FROM visit_tags vt WHERE vt.visit_id = ${visits.id}
      AND vt.tag_id = ${f.tagId} AND vt.deleted_at IS NULL)`);
  }

  const query = db
    .select({
      visit: visits,
      hospitalName: hospitals.name,
      doctorName: doctors.name,
    })
    .from(visits)
    .leftJoin(hospitals, eq(hospitals.id, visits.hospitalId))
    .leftJoin(doctors, eq(doctors.id, visits.doctorId))
    .where(and(...conds))
    .orderBy(desc(visits.visitDate), desc(visits.createdAt));
  const rows = await (f.limit ? query.limit(f.limit) : query);
  if (rows.length === 0) return [];

  const counts = await countDocsByVisit(
    db,
    rows.map((r) => r.visit.id),
  );
  return rows.map((r) => ({
    ...r.visit,
    hospitalName: r.hospitalName,
    doctorName: r.doctorName,
    docCounts: counts.get(r.visit.id) ?? {},
  }));
}

async function countDocsByVisit(db: Db, visitIds: string[]): Promise<Map<string, DocCounts>> {
  const result = new Map<string, DocCounts>();
  // SQLite variable limit is high (32k) but chunk to stay safe on big timelines.
  for (let i = 0; i < visitIds.length; i += 500) {
    const chunk = visitIds.slice(i, i + 500);
    const rows = await db
      .select({
        visitId: documents.visitId,
        type: documents.type,
        n: sql<number>`count(*)`,
      })
      .from(documents)
      .where(and(inArray(documents.visitId, chunk), isNull(documents.deletedAt)))
      .groupBy(documents.visitId, documents.type);
    for (const r of rows) {
      const counts = result.get(r.visitId) ?? {};
      counts[r.type as DocumentType] = r.n;
      result.set(r.visitId, counts);
    }
  }
  return result;
}
