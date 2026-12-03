import { and, desc, eq, gte, isNull, sql } from 'drizzle-orm';

import type { Db } from '@cv/db/client';
import { expenses, hospitals, labValues, medicines, visits, vitals } from '@cv/db/schema';
import { findLabTest } from '@cv/db/seeds/labTests';
import { todayIso } from '@cv/lib/dates';

export interface SuggestionFacts {
  hasFollowUp: boolean;
  topHospital: string | null;
  activeMedicines: number;
  trackedTest: string | null;
  hasSugarReadings: boolean;
  spendYear: number | null;
}

/** Questions built from the person's real data (never generic placeholders). */
export function buildSuggestions(f: SuggestionFacts): string[] {
  const out: string[] = [];
  if (f.hasFollowUp) out.push('When is my next follow-up?');
  if (f.activeMedicines) out.push('Which medicines am I taking now?');
  if (f.hasSugarReadings) out.push('Show my sugar levels this year');
  else if (f.trackedTest) out.push(`How has my ${f.trackedTest} changed?`);
  if (f.spendYear) out.push(`How much did I spend on healthcare in ${f.spendYear}?`);
  if (f.topHospital) out.push(`What was my OP number at ${f.topHospital}?`);
  if (!out.length) out.push('What can you help me with?');
  return out.slice(0, 5);
}

export async function loadSuggestionFacts(db: Db, profileId: string): Promise<SuggestionFacts> {
  const today = todayIso();
  const [follow, top, meds, lab, sugar, spend] = await Promise.all([
    db
      .select({ id: visits.id })
      .from(visits)
      .where(
        and(
          eq(visits.profileId, profileId),
          isNull(visits.deletedAt),
          gte(visits.followUpDate, today),
        ),
      )
      .limit(1),
    db
      .select({ name: hospitals.name, n: sql<number>`count(*)` })
      .from(visits)
      .innerJoin(hospitals, eq(hospitals.id, visits.hospitalId))
      .where(and(eq(visits.profileId, profileId), isNull(visits.deletedAt)))
      .groupBy(hospitals.name)
      .orderBy(desc(sql`count(*)`))
      .limit(1),
    db
      .select({ id: medicines.id })
      .from(medicines)
      .where(
        and(
          eq(medicines.profileId, profileId),
          eq(medicines.status, 'active'),
          isNull(medicines.deletedAt),
        ),
      ),
    db
      .select({ code: labValues.testCode, name: labValues.testNameRaw, n: sql<number>`count(*)` })
      .from(labValues)
      .where(and(eq(labValues.profileId, profileId), isNull(labValues.deletedAt)))
      .groupBy(labValues.testCode, labValues.testNameRaw)
      .orderBy(desc(sql`count(*)`))
      .limit(1),
    db
      .select({ id: vitals.id })
      .from(vitals)
      .where(
        and(eq(vitals.profileId, profileId), eq(vitals.type, 'sugar'), isNull(vitals.deletedAt)),
      )
      .limit(1),
    db
      .select({ on: expenses.paidOn })
      .from(expenses)
      .where(and(eq(expenses.profileId, profileId), isNull(expenses.deletedAt)))
      .orderBy(desc(expenses.paidOn))
      .limit(1),
  ]);
  return {
    hasFollowUp: follow.length > 0,
    topHospital: top[0]?.name ?? null,
    activeMedicines: meds.length,
    trackedTest:
      lab[0] && lab[0].n >= 2
        ? ((lab[0].code && findLabTest(lab[0].code)?.name) ?? lab[0].name)
        : null,
    hasSugarReadings: sugar.length > 0,
    spendYear: spend[0] ? Number(spend[0].on.slice(0, 4)) : null,
  };
}
