import { and, asc, eq, isNull } from 'drizzle-orm';

import type { Db } from '@cv/db/client';
import { doctors, hospitals, visits, type Hospital } from '@cv/db/schema';
import { newId, nowIso } from '@cv/lib/ids';

import { reindexVisitsForHospital } from '../search/indexer';
import { EMPTY_STATS, visitStatsBy, type VisitStats } from '../visits/stats';
import type { HospitalFormOutput } from './schema';

export interface HospitalSummary extends Hospital, VisitStats {}

const matches = (h: Hospital, q: string): boolean =>
  `${h.name} ${h.place ?? ''}`.toLowerCase().includes(q.toLowerCase());

/** Hospitals with visit stats; most recently used first, then alphabetical. */
export async function listHospitals(
  db: Db,
  opts: { profileId?: string | null; search?: string } = {},
): Promise<HospitalSummary[]> {
  const [rows, stats] = await Promise.all([
    db.select().from(hospitals).where(isNull(hospitals.deletedAt)).orderBy(asc(hospitals.name)),
    visitStatsBy(db, 'hospital_id', opts.profileId),
  ]);
  const q = opts.search?.trim();
  return rows
    .filter((h) => !q || matches(h, q))
    .map((h) => ({ ...h, ...(stats.get(h.id) ?? EMPTY_STATS) }))
    .sort(
      (a, b) =>
        (b.lastVisitDate ?? '').localeCompare(a.lastVisitDate ?? '') ||
        a.name.localeCompare(b.name),
    );
}

export async function getHospital(db: Db, id: string): Promise<Hospital | undefined> {
  return db
    .select()
    .from(hospitals)
    .where(and(eq(hospitals.id, id), isNull(hospitals.deletedAt)))
    .get();
}

export async function createHospital(db: Db, input: HospitalFormOutput): Promise<string> {
  const id = newId();
  const now = nowIso();
  await db.insert(hospitals).values({
    id,
    createdAt: now,
    updatedAt: now,
    name: input.name,
    place: input.place,
    phone: input.phone,
    opTimings: input.opTimings,
    opFee: input.opFee ?? null,
    notes: input.notes,
  });
  return id;
}

export async function updateHospital(db: Db, id: string, input: HospitalFormOutput): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .update(hospitals)
      .set({
        name: input.name,
        place: input.place,
        phone: input.phone,
        opTimings: input.opTimings,
        opFee: input.opFee ?? null,
        notes: input.notes,
        updatedAt: nowIso(),
      })
      .where(eq(hospitals.id, id));
    await reindexVisitsForHospital(tx, id); // search text includes the hospital name
  });
}

export type DeleteResult = { ok: true } | { ok: false; visitCount: number };

/** Deleting is blocked while visits reference the hospital — merge instead. */
export async function deleteHospital(db: Db, id: string): Promise<DeleteResult> {
  const used = await db
    .select({ id: visits.id })
    .from(visits)
    .where(and(eq(visits.hospitalId, id), isNull(visits.deletedAt)));
  if (used.length > 0) return { ok: false, visitCount: used.length };
  const now = nowIso();
  await db.transaction(async (tx) => {
    await tx
      .update(doctors)
      .set({ hospitalId: null, updatedAt: now })
      .where(eq(doctors.hospitalId, id));
    await tx.update(hospitals).set({ deletedAt: now, updatedAt: now }).where(eq(hospitals.id, id));
  });
  return { ok: true };
}

/** Moves every visit and doctor from `fromId` to `intoId`, then retires `fromId`. */
export async function mergeHospitals(db: Db, fromId: string, intoId: string): Promise<void> {
  if (fromId === intoId) return;
  const now = nowIso();
  await db.transaction(async (tx) => {
    await tx
      .update(visits)
      .set({ hospitalId: intoId, updatedAt: now })
      .where(eq(visits.hospitalId, fromId));
    await tx
      .update(doctors)
      .set({ hospitalId: intoId, updatedAt: now })
      .where(eq(doctors.hospitalId, fromId));
    await tx
      .update(hospitals)
      .set({ deletedAt: now, updatedAt: now })
      .where(eq(hospitals.id, fromId));
    await reindexVisitsForHospital(tx, intoId);
  });
}
