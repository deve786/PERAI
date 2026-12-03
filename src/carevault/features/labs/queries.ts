import { and, asc, desc, eq, isNull } from 'drizzle-orm';

import type { Db } from '@cv/db/client';
import { labValues, type LabValue } from '@cv/db/schema';
import { findLabTest } from '@cv/db/seeds/labTests';
import { newId, nowIso } from '@cv/lib/ids';

import { toChartValue } from './core';
import { numericValue, type LabDraft } from './model';

type Inserter = Pick<Db, 'insert'>;

export async function insertLabValues(
  tx: Inserter,
  drafts: LabDraft[],
  ctx: {
    profileId: string;
    documentId: string | null;
    visitId: string | null;
    testedOn: string;
    labName: string | null;
  },
): Promise<number> {
  const now = nowIso();
  let n = 0;
  for (const d of drafts) {
    if (!d.testNameRaw.trim() || !d.valueText.trim()) continue;
    const num = numericValue(d.valueText);
    await tx.insert(labValues).values({
      id: newId(),
      createdAt: now,
      updatedAt: now,
      profileId: ctx.profileId,
      documentId: ctx.documentId,
      visitId: ctx.visitId,
      testCode: d.testCode ?? findLabTest(d.testNameRaw)?.code ?? null,
      testNameRaw: d.testNameRaw.trim(),
      valueNumeric: num,
      valueText: num === null ? d.valueText.trim() : null,
      unit: d.unit.trim() || null,
      refLow: d.refLow,
      refHigh: d.refHigh,
      refText: d.refText.trim() || null,
      flag: d.flag,
      testedOn: ctx.testedOn,
      labName: ctx.labName,
    });
    n++;
  }
  return n;
}

export interface TrackedTest {
  /** Catalog code, or the raw name for tests we do not know */
  key: string;
  name: string;
  unit: string | null;
  latest: LabValue;
  /** Chart-unit numeric values, oldest first (for the sparkline) */
  spark: number[];
  count: number;
}

const keyOf = (v: LabValue): string => v.testCode ?? `raw:${v.testNameRaw.toLowerCase()}`;

export async function listTrackedTests(db: Db, profileId: string): Promise<TrackedTest[]> {
  const rows = await db
    .select()
    .from(labValues)
    .where(and(eq(labValues.profileId, profileId), isNull(labValues.deletedAt)))
    .orderBy(asc(labValues.testedOn), asc(labValues.createdAt));
  const groups = new Map<string, LabValue[]>();
  for (const r of rows) groups.set(keyOf(r), [...(groups.get(keyOf(r)) ?? []), r]);
  return [...groups.entries()]
    .map(([key, list]) => {
      const latest = list[list.length - 1];
      return {
        key,
        name: (latest.testCode && findLabTest(latest.testCode)?.name) || latest.testNameRaw,
        unit: latest.unit,
        latest,
        spark: list
          .filter((v) => v.valueNumeric !== null)
          .map((v) => toChartValue(v.testCode, v.unit, v.valueNumeric as number)),
        count: list.length,
      };
    })
    .sort((a, b) => b.latest.testedOn.localeCompare(a.latest.testedOn));
}

export async function labSeries(db: Db, profileId: string, key: string): Promise<LabValue[]> {
  const rows = await db
    .select()
    .from(labValues)
    .where(and(eq(labValues.profileId, profileId), isNull(labValues.deletedAt)))
    .orderBy(asc(labValues.testedOn), asc(labValues.createdAt));
  return rows.filter((r) => keyOf(r) === key);
}

export async function listLabValuesForVisit(db: Db, visitId: string): Promise<LabValue[]> {
  return db
    .select()
    .from(labValues)
    .where(and(eq(labValues.visitId, visitId), isNull(labValues.deletedAt)))
    .orderBy(desc(labValues.testedOn), asc(labValues.testNameRaw));
}

export async function deleteLabValue(db: Db, id: string): Promise<void> {
  const now = nowIso();
  await db.update(labValues).set({ deletedAt: now, updatedAt: now }).where(eq(labValues.id, id));
}
