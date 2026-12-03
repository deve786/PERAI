import { and, eq, isNull, sql } from 'drizzle-orm';

import type { Db } from '@cv/db/client';
import {
  aiExtractions,
  doctors,
  expenses,
  hospitals,
  visits,
  type AiJob,
  type DocumentRow,
} from '@cv/db/schema';
import { newId, nowIso } from '@cv/lib/ids';

import { insertLabValues } from '../labs/queries';
import type { LabDraft } from '../labs/model';
import { insertMedicineDrafts } from '../medicines/queries';
import type { MedicineDraft } from '../medicines/model';
import { rescheduleDoseNotifications } from '../medicines/doseNotifications';
import { syncVisitReminders } from '../reminders/sync';
import { reindexVisit } from '../search/indexer';
import { rupeesToPaise, type BillForm } from './reviewModel';

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

const norm = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

async function hospitalIdFor(tx: Tx, name: string): Promise<string | null> {
  const n = name.trim();
  if (!n) return null;
  const all = await tx.select().from(hospitals).where(isNull(hospitals.deletedAt));
  const found = all.find((h) => norm(h.name) === norm(n));
  if (found) return found.id;
  const now = nowIso();
  const id = newId();
  await tx.insert(hospitals).values({ id, createdAt: now, updatedAt: now, name: n });
  return id;
}

async function doctorIdFor(
  tx: Tx,
  name: string,
  hospitalId: string | null,
  department: string | null,
): Promise<string | null> {
  const n = name.trim();
  if (!n) return null;
  const strip = (s: string) => norm(s).replace(/^dr /, '');
  const all = await tx.select().from(doctors).where(isNull(doctors.deletedAt));
  const found = all.find((d) => strip(d.name) === strip(n));
  if (found) return found.id;
  const now = nowIso();
  const id = newId();
  await tx
    .insert(doctors)
    .values({ id, createdAt: now, updatedAt: now, name: n, hospitalId, department });
  return id;
}

export interface ConfirmContext {
  job: AiJob;
  doc: DocumentRow;
  profileId: string;
  rawResultJson: string;
  /** Count of fields the user changed (see countChanges). */
  fieldsChanged: number;
  docType: string;
}

async function recordExtraction(tx: Tx, ctx: ConfirmContext, confirmed: unknown): Promise<void> {
  const now = nowIso();
  await tx.insert(aiExtractions).values({
    id: newId(),
    createdAt: now,
    updatedAt: now,
    documentId: ctx.doc.id,
    docType: ctx.docType,
    rawResultJson: ctx.rawResultJson,
    confirmedJson: JSON.stringify(confirmed),
    fieldsChangedCount: ctx.fieldsChanged,
    confirmedAt: now,
  });
}

export interface PrescriptionConfirm {
  medicines: MedicineDraft[];
  doctorName: string;
  hospitalName: string;
  diagnosis: string;
  followUpDate: string | null;
  followUpIsSuggested: boolean;
  saveMedicines: boolean;
  startDate?: string;
}

export interface ConfirmSummary {
  medicines: number;
  labs: number;
  expenses: number;
  followUpDate: string | null;
}

/** Writes a confirmed prescription in ONE transaction; then schedules reminders. */
export async function confirmPrescription(
  db: Db,
  ctx: ConfirmContext,
  c: PrescriptionConfirm,
): Promise<ConfirmSummary> {
  let med = 0;
  await db.transaction(async (tx) => {
    const visit = await tx.select().from(visits).where(eq(visits.id, ctx.doc.visitId)).get();
    if (!visit) throw new Error('visit_missing');

    const patch: Partial<typeof visits.$inferInsert> = { updatedAt: nowIso() };
    if (!visit.hospitalId && c.hospitalName.trim())
      patch.hospitalId = await hospitalIdFor(tx, c.hospitalName);
    if (!visit.doctorId && c.doctorName.trim()) {
      patch.doctorId = await doctorIdFor(
        tx,
        c.doctorName,
        patch.hospitalId ?? visit.hospitalId,
        visit.department,
      );
    }
    if (!visit.diagnosis && c.diagnosis.trim()) patch.diagnosis = c.diagnosis.trim();
    if (c.followUpDate) {
      patch.followUpDate = c.followUpDate;
      patch.followUpSource = c.followUpIsSuggested ? 'suggested' : 'manual';
    }
    await tx.update(visits).set(patch).where(eq(visits.id, visit.id));

    if (c.saveMedicines && c.medicines.length) {
      const ids = await insertMedicineDrafts(tx, c.medicines, {
        profileId: ctx.profileId,
        visitId: visit.id,
        documentId: ctx.doc.id,
        startDate: c.startDate,
      });
      med = ids.length;
    }
    await recordExtraction(tx, ctx, c);
    await reindexVisit(tx, visit.id);
  });
  await syncVisitReminders(db, ctx.doc.visitId);
  if (med > 0) await rescheduleDoseNotifications(db);
  return { medicines: med, labs: 0, expenses: 0, followUpDate: c.followUpDate };
}

export interface LabConfirm {
  tests: LabDraft[];
  labName: string;
  reportDate: string;
}

export async function confirmLab(
  db: Db,
  ctx: ConfirmContext,
  c: LabConfirm,
): Promise<ConfirmSummary> {
  let n = 0;
  await db.transaction(async (tx) => {
    n = await insertLabValues(tx, c.tests, {
      profileId: ctx.profileId,
      documentId: ctx.doc.id,
      visitId: ctx.doc.visitId,
      testedOn: c.reportDate,
      labName: c.labName.trim() || null,
    });
    await recordExtraction(tx, ctx, c);
    await reindexVisit(tx, ctx.doc.visitId);
  });
  return { medicines: 0, labs: n, expenses: 0, followUpDate: null };
}

export interface OpConfirm {
  hospitalName: string;
  opNumber: string;
  visitDate: string;
  department: string;
  doctorName: string;
  feeRupees: string;
}

export async function confirmOpTicket(
  db: Db,
  ctx: ConfirmContext,
  c: OpConfirm,
): Promise<ConfirmSummary> {
  let exp = 0;
  await db.transaction(async (tx) => {
    const visit = await tx.select().from(visits).where(eq(visits.id, ctx.doc.visitId)).get();
    if (!visit) throw new Error('visit_missing');
    const hospitalId = (await hospitalIdFor(tx, c.hospitalName)) ?? visit.hospitalId;
    const doctorId =
      (await doctorIdFor(tx, c.doctorName, hospitalId, c.department.trim() || null)) ??
      visit.doctorId;
    await tx
      .update(visits)
      .set({
        hospitalId,
        doctorId,
        opNumber: c.opNumber.trim() || visit.opNumber,
        visitDate: /^\d{4}-\d{2}-\d{2}$/.test(c.visitDate) ? c.visitDate : visit.visitDate,
        department: c.department.trim() || visit.department,
        updatedAt: nowIso(),
      })
      .where(eq(visits.id, visit.id));

    const paise = rupeesToPaise(c.feeRupees);
    if (paise > 0) {
      const existing = await tx
        .select({ n: sql<number>`count(*)` })
        .from(expenses)
        .where(
          and(
            eq(expenses.visitId, visit.id),
            eq(expenses.category, 'consultation'),
            isNull(expenses.deletedAt),
          ),
        )
        .get();
      if (!existing?.n) {
        const now = nowIso();
        await tx.insert(expenses).values({
          id: newId(),
          createdAt: now,
          updatedAt: now,
          visitId: visit.id,
          profileId: visit.profileId,
          category: 'consultation',
          amount: paise,
          paidOn: c.visitDate || visit.visitDate,
        });
        exp = 1;
      }
    }
    await recordExtraction(tx, ctx, c);
    await reindexVisit(tx, visit.id);
  });
  return { medicines: 0, labs: 0, expenses: exp, followUpDate: null };
}

export async function confirmBill(
  db: Db,
  ctx: ConfirmContext,
  c: BillForm,
): Promise<ConfirmSummary> {
  let exp = 0;
  await db.transaction(async (tx) => {
    const visit = await tx.select().from(visits).where(eq(visits.id, ctx.doc.visitId)).get();
    if (!visit) throw new Error('visit_missing');
    const now = nowIso();
    for (const i of c.items) {
      const paise = rupeesToPaise(i.amount);
      if (paise <= 0) continue;
      await tx.insert(expenses).values({
        id: newId(),
        createdAt: now,
        updatedAt: now,
        visitId: visit.id,
        profileId: visit.profileId,
        category: i.category,
        amount: paise,
        paidOn: c.billDate ?? visit.visitDate,
        note: i.description || null,
      });
      exp++;
    }
    if (!visit.hospitalId && c.hospitalName.trim()) {
      await tx
        .update(visits)
        .set({ hospitalId: await hospitalIdFor(tx, c.hospitalName), updatedAt: now })
        .where(eq(visits.id, visit.id));
    }
    await recordExtraction(tx, ctx, c);
    await reindexVisit(tx, visit.id);
  });
  return { medicines: 0, labs: 0, expenses: exp, followUpDate: null };
}

/** Records that the user chose "Discard": the job is cancelled and nothing is saved. */
export async function discardJob(db: Db, jobId: string): Promise<void> {
  const { cancelJob } = await import('./queries');
  await cancelJob(db, jobId);
}
