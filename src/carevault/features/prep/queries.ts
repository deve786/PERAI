import * as Notifications from 'expo-notifications';
import { and, desc, eq, gte, inArray, isNull, or } from 'drizzle-orm';

import type { Db } from '@cv/db/client';
import {
  documents,
  doctors,
  labValues,
  medicines,
  symptomEntries,
  visitPrep,
  visits,
  type SymptomEntry,
  type VisitPrep,
} from '@cv/db/schema';
import { newId, nowIso } from '@cv/lib/ids';
import { todayIso } from '@cv/lib/dates';

import { adherenceFor } from '../medicines/queries';
import { canScheduleNotifications } from '../reminders/notifications';
import { statsOf } from '../vitals/model';
import { listVitals } from '../vitals/queries';
import {
  defaultChecklist,
  parseJsonArray,
  prepReminderAt,
  sinceLastVisit,
  type ChecklistItem,
  type PrepQuestion,
  type SinceSummary,
} from './model';

export interface PrepView {
  prep: VisitPrep;
  questions: PrepQuestion[];
  reports: string[];
  checklist: ChecklistItem[];
}

const view = (p: VisitPrep): PrepView => ({
  prep: p,
  questions: parseJsonArray<PrepQuestion>(p.questionsJson),
  reports: parseJsonArray<string>(p.reportsToCarryJson),
  checklist: parseJsonArray<ChecklistItem>(p.checklistJson),
});

/** Latest lab reports since the visit, its prescription and OP ticket. */
async function defaultReports(
  db: Db,
  visitId: string,
  profileId: string,
  sinceDay: string,
): Promise<string[]> {
  const own = await db
    .select({ id: documents.id, type: documents.type })
    .from(documents)
    .where(
      and(
        eq(documents.visitId, visitId),
        isNull(documents.deletedAt),
        inArray(documents.type, ['prescription', 'op_ticket']),
      ),
    );
  const labs = await db
    .select({ id: documents.id })
    .from(documents)
    .where(
      and(
        eq(documents.profileId, profileId),
        isNull(documents.deletedAt),
        eq(documents.type, 'lab_report'),
        gte(documents.createdAt, sinceDay),
      ),
    )
    .orderBy(desc(documents.createdAt))
    .limit(5);
  return [...own.map((d) => d.id), ...labs.map((d) => d.id)];
}

export async function getOrCreatePrep(db: Db, visitId: string): Promise<PrepView | null> {
  const existing = await db
    .select()
    .from(visitPrep)
    .where(and(eq(visitPrep.visitId, visitId), isNull(visitPrep.deletedAt)))
    .get();
  if (existing) return view(existing);
  const v = await db.select().from(visits).where(eq(visits.id, visitId)).get();
  if (!v) return null;
  const docs = await db
    .select({ type: documents.type, ocr: documents.ocrText })
    .from(documents)
    .where(and(eq(documents.visitId, visitId), isNull(documents.deletedAt)));
  const active = await db
    .select({ id: medicines.id })
    .from(medicines)
    .where(
      and(
        eq(medicines.profileId, v.profileId),
        eq(medicines.status, 'active'),
        isNull(medicines.deletedAt),
      ),
    );
  const checklist = defaultChecklist({
    opNumber: v.opNumber,
    hasPrescription: docs.some((d) => d.type === 'prescription'),
    activeMedicines: active.length,
    lastVisitText: [v.notes, v.diagnosis, ...docs.map((d) => d.ocr)].filter(Boolean).join(' '),
  });
  const now = nowIso();
  const row = {
    id: newId(),
    createdAt: now,
    updatedAt: now,
    visitId,
    questionsJson: '[]',
    reportsToCarryJson: JSON.stringify(await defaultReports(db, visitId, v.profileId, v.visitDate)),
    checklistJson: JSON.stringify(checklist),
    status: 'draft' as const,
  };
  await db.insert(visitPrep).values(row).onConflictDoNothing();
  const saved = await db.select().from(visitPrep).where(eq(visitPrep.visitId, visitId)).get();
  return saved ? view(saved) : null;
}

export async function savePrep(
  db: Db,
  visitId: string,
  patch: Partial<{
    questions: PrepQuestion[];
    reports: string[];
    checklist: ChecklistItem[];
    status: VisitPrep['status'];
  }>,
): Promise<void> {
  await db
    .update(visitPrep)
    .set({
      ...(patch.questions ? { questionsJson: JSON.stringify(patch.questions) } : {}),
      ...(patch.reports ? { reportsToCarryJson: JSON.stringify(patch.reports) } : {}),
      ...(patch.checklist ? { checklistJson: JSON.stringify(patch.checklist) } : {}),
      ...(patch.status ? { status: patch.status } : {}),
      updatedAt: nowIso(),
    })
    .where(eq(visitPrep.visitId, visitId));
}

/** Since-last-visit summary for the visit being followed up. */
export async function loadSince(db: Db, visitId: string): Promise<SinceSummary | null> {
  const v = await db.select().from(visits).where(eq(visits.id, visitId)).get();
  if (!v) return null;
  const since = v.visitDate;
  const meds = await db
    .select({
      name: medicines.name,
      startDate: medicines.startDate,
      status: medicines.status,
      updatedAt: medicines.updatedAt,
    })
    .from(medicines)
    .where(and(eq(medicines.profileId, v.profileId), isNull(medicines.deletedAt)));
  const adh = await adherenceFor(db, null, v.profileId, new Date(`${since}T00:00:00`), new Date());
  const labs = await db
    .select()
    .from(labValues)
    .where(
      and(
        eq(labValues.profileId, v.profileId),
        isNull(labValues.deletedAt),
        gte(labValues.testedOn, since),
      ),
    );
  const vit: { label: string; average: string; count: number }[] = [];
  for (const [t, label] of [
    ['bp', 'BP'],
    ['sugar', 'Sugar'],
    ['weight', 'Weight'],
  ] as const) {
    const rows = await listVitals(db, v.profileId, t, new Date(`${since}T00:00:00`).toISOString());
    if (!rows.length) continue;
    const s = statsOf(rows);
    vit.push({
      label,
      count: s.count,
      average:
        t === 'bp' ? `${Math.round(s.avg1 ?? 0)}/${Math.round(s.avg2 ?? 0)}` : String(s.avg1),
    });
  }
  const sym = await db
    .select()
    .from(symptomEntries)
    .where(
      and(
        eq(symptomEntries.profileId, v.profileId),
        isNull(symptomEntries.deletedAt),
        gte(symptomEntries.loggedAt, since),
      ),
    );
  return sinceLastVisit({
    sinceDay: since,
    medicines: meds,
    adherence: adh.percent,
    labs: labs.map((l) => ({
      name: l.testNameRaw,
      value: `${l.valueNumeric ?? l.valueText ?? ''} ${l.unit ?? ''}`.trim(),
      flag: l.flag,
      testedOn: l.testedOn,
    })),
    vitals: vit,
    symptoms: sym.map((s) => ({ symptom: s.symptom, severity: s.severity, loggedAt: s.loggedAt })),
  });
}

/**
 * Creates a prep for every upcoming follow-up and schedules the "Prepare for your visit"
 * notification 2 days before (9 AM). Idempotent; safe on every app start.
 */
export async function ensureUpcomingPreps(db: Db): Promise<void> {
  const today = todayIso();
  const rows = await db
    .select({ id: visits.id, follow: visits.followUpDate, doctor: doctors.name })
    .from(visits)
    .leftJoin(doctors, eq(doctors.id, visits.doctorId))
    .where(and(isNull(visits.deletedAt), gte(visits.followUpDate, today)));
  const canNotify = await canScheduleNotifications();
  const scheduled = canNotify
    ? new Set((await Notifications.getAllScheduledNotificationsAsync()).map((n) => n.identifier))
    : new Set<string>();
  for (const r of rows) {
    await getOrCreatePrep(db, r.id);
    if (!canNotify || !r.follow) continue;
    const at = prepReminderAt(r.follow);
    const id = `prep:${r.id}:${r.follow}`;
    if (at.getTime() <= Date.now() || scheduled.has(id)) continue;
    await Notifications.scheduleNotificationAsync({
      identifier: id,
      content: {
        title: 'Prepare for your visit',
        body: `Prepare for your visit${r.doctor ? ` to ${r.doctor}` : ''} on ${r.follow.split('-').reverse().join('/')}.`,
        data: { kind: 'prep', visitId: r.id },
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at },
    });
    await db.update(visitPrep).set({ notificationId: id }).where(eq(visitPrep.visitId, r.id));
  }
}

// ---------------------------------------------------------------- symptoms
export async function addSymptom(
  db: Db,
  s: {
    profileId: string;
    symptom: string;
    severity: number;
    startedOn: string | null;
    note: string | null;
    linkedVisitId: string | null;
  },
): Promise<void> {
  const now = nowIso();
  await db
    .insert(symptomEntries)
    .values({ id: newId(), createdAt: now, updatedAt: now, loggedAt: now, ...s });
}

export async function listSymptoms(
  db: Db,
  profileId: string,
  linkedVisitId?: string,
): Promise<SymptomEntry[]> {
  return db
    .select()
    .from(symptomEntries)
    .where(
      and(
        eq(symptomEntries.profileId, profileId),
        isNull(symptomEntries.deletedAt),
        linkedVisitId
          ? or(
              eq(symptomEntries.linkedVisitId, linkedVisitId),
              isNull(symptomEntries.linkedVisitId),
            )
          : undefined,
      ),
    )
    .orderBy(desc(symptomEntries.loggedAt));
}

export async function deleteSymptom(db: Db, id: string): Promise<void> {
  const now = nowIso();
  await db
    .update(symptomEntries)
    .set({ deletedAt: now, updatedAt: now })
    .where(eq(symptomEntries.id, id));
}
