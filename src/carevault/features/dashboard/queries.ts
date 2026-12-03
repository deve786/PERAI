import { and, asc, eq, gte, isNull, lt, sql } from 'drizzle-orm';

import type { Db } from '@cv/db/client';
import { doseLogs, documents, expenses, hospitals, doctors, visits } from '@cv/db/schema';
import { todayIso } from '@cv/lib/dates';

import { listReadyJobs } from '../ai/queries';
import { listTrackedTests, type TrackedTest } from '../labs/queries';
import { listRefillsNeeded } from '../medicines/queries';
import { getSetting } from '../settings/queries';
import { latestVitals, listVitals } from '../vitals/queries';
import { statsOf } from '../vitals/model';
import type { Vital, VitalType } from '@cv/db/schema';
import {
  adherencePercent,
  dotCalendar,
  percentChange,
  spendByCategory,
  spendPerMonth,
  topN,
  visitsPerMonth,
  yearTotal,
} from './aggregate';

export interface Dashboard {
  year: number;
  nextFollowUp: {
    visitId: string;
    date: string;
    hospital: string | null;
    doctor: string | null;
  } | null;
  nextDoseAt: string | null;
  refills: number;
  visits: {
    count: number;
    perMonth: number[];
    topHospitals: { name: string; count: number }[];
    topDoctors: { name: string; count: number }[];
  };
  spend: {
    total: number;
    lastYear: number;
    change: number | null;
    perMonth: number[];
    byCategory: { category: string; amount: number }[];
  };
  meds: {
    week: number | null;
    month: number | null;
    dots: { day: string; state: 'all' | 'some' | 'none' }[];
  };
  labs: (TrackedTest & { previous: number | null })[];
  vitals: Partial<Record<VitalType, { latest: Vital; avg1: number | null; avg2: number | null }>>;
  dataHealth: { toReview: number; visitsWithoutDocs: number; lastBackup: string };
}

export async function loadDashboard(db: Db, profileId: string, year: number): Promise<Dashboard> {
  const today = todayIso();
  const visitRows = await db
    .select({
      id: visits.id,
      date: visits.visitDate,
      follow: visits.followUpDate,
      hospital: hospitals.name,
      doctor: doctors.name,
    })
    .from(visits)
    .leftJoin(hospitals, eq(hospitals.id, visits.hospitalId))
    .leftJoin(doctors, eq(doctors.id, visits.doctorId))
    .where(and(eq(visits.profileId, profileId), isNull(visits.deletedAt)));
  const inYear = visitRows.filter((v) => Number(v.date.slice(0, 4)) === year);
  const upcoming = visitRows
    .filter((v) => v.follow && v.follow >= today)
    .sort((a, b) => (a.follow as string).localeCompare(b.follow as string))[0];

  const expRows = await db
    .select({ paidOn: expenses.paidOn, amount: expenses.amount, category: expenses.category })
    .from(expenses)
    .where(and(eq(expenses.profileId, profileId), isNull(expenses.deletedAt)));

  const now = new Date();
  const since30 = new Date(now.getTime() - 30 * 86_400_000).toISOString();
  const since7 = new Date(now.getTime() - 7 * 86_400_000).toISOString();
  const logs = await db
    .select({ scheduledAt: doseLogs.scheduledAt, status: doseLogs.status })
    .from(doseLogs)
    .where(
      and(
        eq(doseLogs.profileId, profileId),
        isNull(doseLogs.deletedAt),
        gte(doseLogs.scheduledAt, since30),
      ),
    );
  const next = await db
    .select({ at: doseLogs.scheduledAt })
    .from(doseLogs)
    .where(
      and(
        eq(doseLogs.profileId, profileId),
        eq(doseLogs.status, 'pending'),
        gte(doseLogs.scheduledAt, now.toISOString()),
      ),
    )
    .orderBy(asc(doseLogs.scheduledAt))
    .limit(1);

  const tracked = (await listTrackedTests(db, profileId)).filter((t) => t.count >= 2);
  const latest = await latestVitals(db, profileId);
  const vitalsOut: Dashboard['vitals'] = {};
  for (const t of ['bp', 'sugar', 'weight'] as VitalType[]) {
    const l = latest[t];
    if (!l) continue;
    const s = statsOf(await listVitals(db, profileId, t, since30));
    vitalsOut[t] = { latest: l, avg1: s.avg1, avg2: s.avg2 };
  }

  const withDocs = await db
    .select({ visitId: documents.visitId, n: sql<number>`count(*)` })
    .from(documents)
    .where(isNull(documents.deletedAt))
    .groupBy(documents.visitId);
  const docSet = new Set(withDocs.map((d) => d.visitId));
  const ready = (await listReadyJobs(db)).filter((r) => r.profileId === profileId);

  return {
    year,
    nextFollowUp: upcoming
      ? {
          visitId: upcoming.id,
          date: upcoming.follow as string,
          hospital: upcoming.hospital,
          doctor: upcoming.doctor,
        }
      : null,
    nextDoseAt: next[0]?.at ?? null,
    refills: (await listRefillsNeeded(db, profileId)).length,
    visits: {
      count: inYear.length,
      perMonth: visitsPerMonth(
        visitRows.map((v) => v.date),
        year,
      ),
      topHospitals: topN(inYear.map((v) => v.hospital)),
      topDoctors: topN(inYear.map((v) => v.doctor)),
    },
    spend: {
      total: yearTotal(expRows, year),
      lastYear: yearTotal(expRows, year - 1),
      change: percentChange(yearTotal(expRows, year), yearTotal(expRows, year - 1)),
      perMonth: spendPerMonth(expRows, year),
      byCategory: spendByCategory(expRows, year),
    },
    meds: {
      week: adherencePercent(
        logs
          .filter((l) => l.scheduledAt >= since7 && l.scheduledAt < now.toISOString())
          .map((l) => l.status),
      ),
      month: adherencePercent(
        logs.filter((l) => l.scheduledAt < now.toISOString()).map((l) => l.status),
      ),
      dots: dotCalendar(logs, 30, now),
    },
    labs: tracked.map((t) => ({
      ...t,
      previous: t.spark.length >= 2 ? t.spark[t.spark.length - 2] : null,
    })),
    vitals: vitalsOut,
    dataHealth: {
      toReview: ready.length,
      visitsWithoutDocs: visitRows.filter((v) => !docSet.has(v.id)).length,
      lastBackup: await getSetting(db, 'last_backup_at'),
    },
  };
}

/** Years that have any visit or expense, newest first (for the year selector). */
export async function dashboardYears(db: Db, profileId: string): Promise<number[]> {
  const rows = await db
    .select({ d: visits.visitDate })
    .from(visits)
    .where(
      and(eq(visits.profileId, profileId), isNull(visits.deletedAt), lt(visits.visitDate, '9999')),
    );
  const ys = new Set(rows.map((r) => Number(r.d.slice(0, 4))));
  ys.add(new Date().getFullYear());
  return [...ys].sort((a, b) => b - a);
}
