import { and, asc, eq, isNull } from 'drizzle-orm';

import type { Db } from '@cv/db/client';
import { doctors, hospitals, visits, type Doctor } from '@cv/db/schema';
import { newId, nowIso } from '@cv/lib/ids';

import type { DeleteResult } from '../hospitals/queries';
import { reindexVisitsForDoctor } from '../search/indexer';
import { EMPTY_STATS, visitStatsBy, type VisitStats } from '../visits/stats';
import type { DoctorFormOutput } from './schema';

export interface DoctorSummary extends Doctor, VisitStats {
  hospitalName: string | null;
}

/** Doctors with hospital name + visit stats; optionally filtered by hospital and search text. */
export async function listDoctors(
  db: Db,
  opts: { profileId?: string | null; hospitalId?: string | null; search?: string } = {},
): Promise<DoctorSummary[]> {
  const [rows, stats] = await Promise.all([
    db
      .select({ doctor: doctors, hospitalName: hospitals.name })
      .from(doctors)
      .leftJoin(hospitals, eq(hospitals.id, doctors.hospitalId))
      .where(
        and(
          isNull(doctors.deletedAt),
          opts.hospitalId ? eq(doctors.hospitalId, opts.hospitalId) : undefined,
        ),
      )
      .orderBy(asc(doctors.name)),
    visitStatsBy(db, 'doctor_id', opts.profileId),
  ]);
  const q = opts.search?.trim().toLowerCase();
  return rows
    .filter(
      (r) =>
        !q ||
        `${r.doctor.name} ${r.doctor.department ?? ''} ${r.hospitalName ?? ''}`
          .toLowerCase()
          .includes(q),
    )
    .map((r) => ({
      ...r.doctor,
      hospitalName: r.hospitalName,
      ...(stats.get(r.doctor.id) ?? EMPTY_STATS),
    }))
    .sort(
      (a, b) =>
        (b.lastVisitDate ?? '').localeCompare(a.lastVisitDate ?? '') ||
        a.name.localeCompare(b.name),
    );
}

export async function getDoctor(db: Db, id: string): Promise<Doctor | undefined> {
  return db
    .select()
    .from(doctors)
    .where(and(eq(doctors.id, id), isNull(doctors.deletedAt)))
    .get();
}

export async function createDoctor(db: Db, input: DoctorFormOutput): Promise<string> {
  const id = newId();
  const now = nowIso();
  await db.insert(doctors).values({
    id,
    createdAt: now,
    updatedAt: now,
    name: input.name,
    department: input.department,
    hospitalId: input.hospitalId ?? null,
    phone: input.phone,
    consultDays: input.consultDays,
    fee: input.fee ?? null,
    notes: input.notes,
  });
  return id;
}

export async function updateDoctor(db: Db, id: string, input: DoctorFormOutput): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .update(doctors)
      .set({
        name: input.name,
        department: input.department,
        hospitalId: input.hospitalId ?? null,
        phone: input.phone,
        consultDays: input.consultDays,
        fee: input.fee ?? null,
        notes: input.notes,
        updatedAt: nowIso(),
      })
      .where(eq(doctors.id, id));
    await reindexVisitsForDoctor(tx, id);
  });
}

export async function deleteDoctor(db: Db, id: string): Promise<DeleteResult> {
  const used = await db
    .select({ id: visits.id })
    .from(visits)
    .where(and(eq(visits.doctorId, id), isNull(visits.deletedAt)));
  if (used.length > 0) return { ok: false, visitCount: used.length };
  const now = nowIso();
  await db.update(doctors).set({ deletedAt: now, updatedAt: now }).where(eq(doctors.id, id));
  return { ok: true };
}

export async function mergeDoctors(db: Db, fromId: string, intoId: string): Promise<void> {
  if (fromId === intoId) return;
  const now = nowIso();
  await db.transaction(async (tx) => {
    await tx
      .update(visits)
      .set({ doctorId: intoId, updatedAt: now })
      .where(eq(visits.doctorId, fromId));
    await tx.update(doctors).set({ deletedAt: now, updatedAt: now }).where(eq(doctors.id, fromId));
    await reindexVisitsForDoctor(tx, intoId);
  });
}
