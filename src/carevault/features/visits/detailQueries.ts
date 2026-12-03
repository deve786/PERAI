import { and, asc, eq, isNull } from 'drizzle-orm';

import type { Db } from '@cv/db/client';
import {
  doctors,
  expenses,
  hospitals,
  tags,
  visitTags,
  visits,
  type DocumentRow,
  type Doctor,
  type Expense,
  type Hospital,
  type Visit,
} from '@cv/db/schema';

import { listVisitDocuments } from '../documents/queries';

export interface VisitDetail {
  visit: Visit;
  hospital: Hospital | null;
  doctor: Doctor | null;
  documents: DocumentRow[];
  expenses: Expense[];
  tags: string[];
}

export async function getVisitDetail(db: Db, id: string): Promise<VisitDetail | null> {
  const row = await db
    .select({ visit: visits, hospital: hospitals, doctor: doctors })
    .from(visits)
    .leftJoin(hospitals, eq(hospitals.id, visits.hospitalId))
    .leftJoin(doctors, eq(doctors.id, visits.doctorId))
    .where(and(eq(visits.id, id), isNull(visits.deletedAt)))
    .get();
  if (!row) return null;

  const [docs, exps, tagRows] = await Promise.all([
    listVisitDocuments(db, id),
    db
      .select()
      .from(expenses)
      .where(and(eq(expenses.visitId, id), isNull(expenses.deletedAt)))
      .orderBy(asc(expenses.createdAt)),
    db
      .select({ name: tags.name })
      .from(visitTags)
      .innerJoin(tags, eq(tags.id, visitTags.tagId))
      .where(and(eq(visitTags.visitId, id), isNull(visitTags.deletedAt), isNull(tags.deletedAt))),
  ]);

  return {
    visit: row.visit,
    hospital: row.hospital,
    doctor: row.doctor,
    documents: docs,
    expenses: exps,
    tags: tagRows.map((t) => t.name),
  };
}
