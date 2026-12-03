import { and, asc, desc, eq, gte, inArray, isNull, lt, lte, ne, or } from 'drizzle-orm';

import type { Db } from '@cv/db/client';
import {
  doseLogs,
  medicines,
  type DoseLog,
  type DoseStatus,
  type Medicine,
  type MedicineStatus,
} from '@cv/db/schema';
import { newId, nowIso } from '@cv/lib/ids';
import { todayIso } from '@cv/lib/dates';

import { reindexVisit } from '../search/indexer';
import { getSetting } from '../settings/queries';
import { draftFromRow, type MedicineDraft } from './model';
import { endDateFor } from './shorthand';
import { decrementStock } from './stock';
import { DEFAULT_SLOT_TIMES, type SlotTimes } from './dosePlan';

type Inserter = Pick<Db, 'insert'>;

const orNull = (s: string): string | null => (s.trim() ? s.trim() : null);

function rowValues(
  d: MedicineDraft,
  ctx: { profileId: string; visitId: string | null; documentId: string | null; startDate: string },
) {
  const times = d.isSos ? 0 : d.slots.length;
  const start = ctx.startDate;
  return {
    profileId: ctx.profileId,
    visitId: ctx.visitId,
    documentId: ctx.documentId,
    name: d.name.trim(),
    genericName: orNull(d.genericName),
    strength: orNull(d.strength),
    form: d.form,
    doseAmount: orNull(d.doseAmount),
    frequencyPattern: orNull(d.frequencyPattern),
    timesPerDay: times,
    slots: JSON.stringify(d.isSos ? [] : d.slots),
    foodTiming: d.foodTiming,
    startDate: start,
    endDate: d.durationDays && !d.isOngoing ? endDateFor(start, d.durationDays) : null,
    durationDays: d.durationDays,
    isSos: d.isSos,
    isOngoing: d.isOngoing || (!d.isSos && !d.durationDays),
    instructions: orNull(d.instructions),
    stockCount: d.stockCount,
    remindersEnabled: d.remindersEnabled && !d.isSos,
  };
}

/** Inserts medicines (used inside the review "Confirm" transaction). Returns the new ids. */
export async function insertMedicineDrafts(
  tx: Inserter,
  drafts: MedicineDraft[],
  ctx: { profileId: string; visitId: string | null; documentId: string | null; startDate?: string },
): Promise<string[]> {
  const now = nowIso();
  const ids: string[] = [];
  for (const d of drafts) {
    const id = newId();
    ids.push(id);
    await tx.insert(medicines).values({
      id,
      createdAt: now,
      updatedAt: now,
      status: 'active',
      ...rowValues(d, { ...ctx, startDate: ctx.startDate ?? todayIso() }),
    });
  }
  return ids;
}

/** Manual add / edit of one medicine. */
export async function saveMedicineDraft(
  db: Db,
  profileId: string,
  d: MedicineDraft,
  /** For a new medicine added from a visit: link it to that visit. */
  link?: { visitId: string | null },
): Promise<string> {
  if (!d.id) {
    const [id] = await insertMedicineDrafts(db, [d], {
      profileId,
      visitId: link?.visitId ?? null,
      documentId: null,
    });
    if (link?.visitId) await reindexVisit(db, link.visitId);
    return id;
  }
  const existing = await db.select().from(medicines).where(eq(medicines.id, d.id)).get();
  const v = rowValues(d, {
    profileId,
    visitId: existing?.visitId ?? null,
    documentId: existing?.documentId ?? null,
    startDate: existing?.startDate ?? todayIso(),
  });
  await db
    .update(medicines)
    .set({ ...v, updatedAt: nowIso() })
    .where(eq(medicines.id, d.id));
  if (existing?.visitId) await reindexVisit(db, existing.visitId);
  return d.id;
}

export async function setMedicineStatus(db: Db, id: string, status: MedicineStatus): Promise<void> {
  await db.update(medicines).set({ status, updatedAt: nowIso() }).where(eq(medicines.id, id));
}

export async function deleteMedicine(db: Db, id: string): Promise<void> {
  const now = nowIso();
  const m = await db.select().from(medicines).where(eq(medicines.id, id)).get();
  await db
    .update(medicines)
    .set({ deletedAt: now, updatedAt: now, status: 'stopped' })
    .where(eq(medicines.id, id));
  if (m?.visitId) await reindexVisit(db, m.visitId);
}

/** Undo for delete: brings a deleted medicine back (as stopped, so no reminders restart by surprise). */
export async function restoreMedicine(db: Db, id: string): Promise<void> {
  await db
    .update(medicines)
    .set({ deletedAt: null, updatedAt: nowIso() })
    .where(eq(medicines.id, id));
  const m = await db.select().from(medicines).where(eq(medicines.id, id)).get();
  if (m?.visitId) await reindexVisit(db, m.visitId);
}

export async function getMedicine(db: Db, id: string): Promise<Medicine | null> {
  return (
    (await db
      .select()
      .from(medicines)
      .where(and(eq(medicines.id, id), isNull(medicines.deletedAt)))
      .get()) ?? null
  );
}

export async function listMedicines(
  db: Db,
  profileId: string,
  which: 'current' | 'past',
): Promise<Medicine[]> {
  const statuses: MedicineStatus[] =
    which === 'current' ? ['active', 'paused'] : ['completed', 'stopped'];
  return db
    .select()
    .from(medicines)
    .where(
      and(
        eq(medicines.profileId, profileId),
        isNull(medicines.deletedAt),
        inArray(medicines.status, statuses),
      ),
    )
    .orderBy(which === 'current' ? asc(medicines.name) : desc(medicines.updatedAt));
}

export async function listMedicinesForVisit(db: Db, visitId: string): Promise<Medicine[]> {
  return db
    .select()
    .from(medicines)
    .where(and(eq(medicines.visitId, visitId), isNull(medicines.deletedAt)))
    .orderBy(asc(medicines.name));
}

/** Active medicines that ran past their end date become "completed". */
export async function completeExpiredMedicines(db: Db, today: string = todayIso()): Promise<void> {
  await db
    .update(medicines)
    .set({ status: 'completed', updatedAt: nowIso() })
    .where(
      and(
        eq(medicines.status, 'active'),
        isNull(medicines.deletedAt),
        lt(medicines.endDate, today),
      ),
    );
}

export async function getSlotTimes(db: Db): Promise<SlotTimes> {
  const [morning, afternoon, evening, night] = await Promise.all([
    getSetting(db, 'slot_time_morning'),
    getSetting(db, 'slot_time_afternoon'),
    getSetting(db, 'slot_time_evening'),
    getSetting(db, 'slot_time_night'),
  ]);
  return {
    morning: morning || DEFAULT_SLOT_TIMES.morning,
    afternoon: afternoon || DEFAULT_SLOT_TIMES.afternoon,
    evening: evening || DEFAULT_SLOT_TIMES.evening,
    night: night || DEFAULT_SLOT_TIMES.night,
  };
}

// ---------------------------------------------------------------- dose logs

export interface TodayDose {
  log: DoseLog;
  medicine: Medicine;
}

export async function listDosesForDay(
  db: Db,
  profileId: string,
  dayIso: string,
): Promise<TodayDose[]> {
  const from = new Date(`${dayIso}T00:00:00`).toISOString();
  const to = new Date(new Date(`${dayIso}T00:00:00`).getTime() + 86_400_000).toISOString();
  const rows = await db
    .select({ log: doseLogs, medicine: medicines })
    .from(doseLogs)
    .innerJoin(medicines, eq(medicines.id, doseLogs.medicineId))
    .where(
      and(
        eq(doseLogs.profileId, profileId),
        isNull(doseLogs.deletedAt),
        isNull(medicines.deletedAt),
        gte(doseLogs.scheduledAt, from),
        lt(doseLogs.scheduledAt, to),
        ne(doseLogs.slot, 'sos'),
      ),
    )
    .orderBy(asc(doseLogs.scheduledAt));
  return rows;
}

/** Marks one dose. Taken reduces stock; returns the medicine's stock before/after. */
export async function markDose(
  db: Db,
  logId: string,
  status: Extract<DoseStatus, 'taken' | 'skipped' | 'pending'>,
): Promise<{ medicine: Medicine; before: number | null; after: number | null } | null> {
  const row = await db
    .select({ log: doseLogs, medicine: medicines })
    .from(doseLogs)
    .innerJoin(medicines, eq(medicines.id, doseLogs.medicineId))
    .where(eq(doseLogs.id, logId))
    .get();
  if (!row) return null;
  const now = nowIso();
  const wasTaken = row.log.status === 'taken';
  await db
    .update(doseLogs)
    .set({ status, actionAt: status === 'pending' ? null : now, updatedAt: now })
    .where(eq(doseLogs.id, logId));

  const before = row.medicine.stockCount;
  let after = before;
  if (status === 'taken' && !wasTaken) after = decrementStock(before, row.medicine.doseAmount);
  if (status !== 'taken' && wasTaken && before !== null) {
    // Undo a Taken: give the unit(s) back.
    after = before + (before - (decrementStock(before, row.medicine.doseAmount) ?? before));
  }
  if (after !== before) {
    await db
      .update(medicines)
      .set({ stockCount: after, updatedAt: now })
      .where(eq(medicines.id, row.medicine.id));
  }
  return { medicine: row.medicine, before, after };
}

/** Taken / Skip for every open dose of a profile at one scheduled time (notification actions). */
export async function markSlotDoses(
  db: Db,
  profileId: string,
  scheduledAtIso: string,
  status: 'taken' | 'skipped' | 'snoozed',
): Promise<{ medicine: Medicine; before: number | null; after: number | null }[]> {
  const logs = await db
    .select()
    .from(doseLogs)
    .where(
      and(
        eq(doseLogs.profileId, profileId),
        eq(doseLogs.scheduledAt, scheduledAtIso),
        inArray(doseLogs.status, ['pending', 'snoozed']),
      ),
    );
  const out: { medicine: Medicine; before: number | null; after: number | null }[] = [];
  for (const l of logs) {
    if (status === 'snoozed') {
      await db
        .update(doseLogs)
        .set({ status: 'snoozed', updatedAt: nowIso() })
        .where(eq(doseLogs.id, l.id));
    } else {
      const r = await markDose(db, l.id, status);
      if (r) out.push(r);
    }
  }
  return out;
}

/** "Took it now" for an as-needed medicine. */
export async function logSosDose(
  db: Db,
  medicineId: string,
): Promise<{ before: number | null; after: number | null } | null> {
  const m = await getMedicine(db, medicineId);
  if (!m) return null;
  const now = nowIso();
  await db.insert(doseLogs).values({
    id: newId(),
    createdAt: now,
    updatedAt: now,
    medicineId,
    profileId: m.profileId,
    scheduledAt: now,
    slot: 'sos',
    status: 'taken',
    actionAt: now,
  });
  const after = decrementStock(m.stockCount, m.doseAmount);
  if (after !== m.stockCount) {
    await db
      .update(medicines)
      .set({ stockCount: after, updatedAt: now })
      .where(eq(medicines.id, medicineId));
  }
  return { before: m.stockCount, after };
}

/** Open doses older than the grace period become "missed". */
export async function markMissedDoses(db: Db, nowMs: number, graceMinutes: number): Promise<void> {
  const cutoff = new Date(nowMs - graceMinutes * 60_000).toISOString();
  await db
    .update(doseLogs)
    .set({ status: 'missed', updatedAt: nowIso() })
    .where(
      and(
        inArray(doseLogs.status, ['pending', 'snoozed']),
        lte(doseLogs.scheduledAt, cutoff),
        ne(doseLogs.slot, 'sos'),
      ),
    );
}

export async function addStock(db: Db, medicineId: string, units: number): Promise<void> {
  const m = await getMedicine(db, medicineId);
  if (!m) return;
  await db
    .update(medicines)
    .set({ stockCount: (m.stockCount ?? 0) + units, updatedAt: nowIso() })
    .where(eq(medicines.id, medicineId));
}

// ------------------------------------------------------------------ adherence

export interface Adherence {
  taken: number;
  total: number;
  /** 0–100, null when there were no scheduled doses */
  percent: number | null;
}

/** Share of scheduled doses taken in [fromIso, toIso) (skipped and missed count against). */
export async function adherenceFor(
  db: Db,
  medicineId: string | null,
  profileId: string,
  from: Date,
  to: Date,
): Promise<Adherence> {
  const rows = await db
    .select({ status: doseLogs.status })
    .from(doseLogs)
    .where(
      and(
        eq(doseLogs.profileId, profileId),
        medicineId ? eq(doseLogs.medicineId, medicineId) : undefined,
        gte(doseLogs.scheduledAt, from.toISOString()),
        lt(doseLogs.scheduledAt, to.toISOString()),
        ne(doseLogs.slot, 'sos'),
        or(
          eq(doseLogs.status, 'taken'),
          eq(doseLogs.status, 'skipped'),
          eq(doseLogs.status, 'missed'),
        ),
      ),
    );
  const taken = rows.filter((r) => r.status === 'taken').length;
  return {
    taken,
    total: rows.length,
    percent: rows.length ? Math.round((taken / rows.length) * 100) : null,
  };
}

export async function editDraft(db: Db, id: string): Promise<MedicineDraft | null> {
  const m = await getMedicine(db, id);
  return m ? draftFromRow(m) : null;
}

export interface RefillItem {
  medicine: Medicine;
  daysLeft: number;
}

/** Active medicines with tracked stock that covers the alert window or less. */
export async function listRefillsNeeded(db: Db, profileId: string): Promise<RefillItem[]> {
  const { refillDue, daysOfStockLeft, unitsPerDay } = await import('./stock');
  const rows = await db
    .select()
    .from(medicines)
    .where(
      and(
        eq(medicines.profileId, profileId),
        eq(medicines.status, 'active'),
        isNull(medicines.deletedAt),
      ),
    );
  const out: RefillItem[] = [];
  for (const m of rows) {
    if (m.stockCount === null || m.isSos) continue;
    const perDay = unitsPerDay(m.timesPerDay, m.doseAmount);
    const remaining = m.endDate
      ? Math.max(
          0,
          Math.round(
            (new Date(`${m.endDate}T00:00:00`).getTime() -
              new Date(`${todayIso()}T00:00:00`).getTime()) /
              86_400_000,
          ) + 1,
        )
      : null;
    if (refillDue(m.stockCount, perDay, m.refillAlertDays, remaining)) {
      out.push({ medicine: m, daysLeft: daysOfStockLeft(m.stockCount, perDay) ?? 0 });
    }
  }
  return out.sort((a, b) => a.daysLeft - b.daysLeft);
}
