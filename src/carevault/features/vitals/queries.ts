import { and, asc, desc, eq, gte, inArray, isNull, lte } from 'drizzle-orm';

import type { Db } from '@cv/db/client';
import { labValues, vitals, type Vital, type VitalContext, type VitalType } from '@cv/db/schema';
import { newId, nowIso } from '@cv/lib/ids';

import { getSetting } from '../settings/queries';
import {
  DEFAULT_UNITS,
  VITAL_META,
  type TempUnit,
  type SugarUnit,
  type UnitPrefs,
  type WeightUnit,
} from './model';

export interface VitalInput {
  profileId: string;
  type: VitalType;
  /** Canonical units */
  value1: number;
  value2: number | null;
  context: VitalContext | null;
  measuredAt: string;
  note: string | null;
}

export async function addVital(db: Pick<Db, 'insert'>, v: VitalInput): Promise<string> {
  const id = newId();
  const now = nowIso();
  await db.insert(vitals).values({
    id,
    createdAt: now,
    updatedAt: now,
    profileId: v.profileId,
    type: v.type,
    value1: v.value1,
    value2: v.value2,
    unit: VITAL_META[v.type].unit,
    context: v.context,
    measuredAt: v.measuredAt,
    note: v.note,
    source: 'manual',
  });
  return id;
}

export async function deleteVital(db: Db, id: string): Promise<void> {
  const now = nowIso();
  await db.update(vitals).set({ deletedAt: now, updatedAt: now }).where(eq(vitals.id, id));
}

export async function listVitals(
  db: Db,
  profileId: string,
  type: VitalType,
  fromIso?: string | null,
  toIso?: string | null,
): Promise<Vital[]> {
  return db
    .select()
    .from(vitals)
    .where(
      and(
        eq(vitals.profileId, profileId),
        eq(vitals.type, type),
        isNull(vitals.deletedAt),
        fromIso ? gte(vitals.measuredAt, fromIso) : undefined,
        toIso ? lte(vitals.measuredAt, toIso) : undefined,
      ),
    )
    .orderBy(asc(vitals.measuredAt));
}

/** Latest reading of each type for a profile. */
export async function latestVitals(
  db: Db,
  profileId: string,
): Promise<Partial<Record<VitalType, Vital>>> {
  const rows = await db
    .select()
    .from(vitals)
    .where(and(eq(vitals.profileId, profileId), isNull(vitals.deletedAt)))
    .orderBy(desc(vitals.measuredAt));
  const out: Partial<Record<VitalType, Vital>> = {};
  for (const r of rows) if (!out[r.type]) out[r.type] = r;
  return out;
}

/** Glucose lab results (FBS/PPBS/RBS) to show as markers on the sugar chart. */
export async function labGlucose(db: Db, profileId: string, fromDay: string | null) {
  return db
    .select({
      testCode: labValues.testCode,
      value: labValues.valueNumeric,
      unit: labValues.unit,
      testedOn: labValues.testedOn,
      visitId: labValues.visitId,
    })
    .from(labValues)
    .where(
      and(
        eq(labValues.profileId, profileId),
        isNull(labValues.deletedAt),
        inArray(labValues.testCode, ['FBS', 'PPBS', 'RBS']),
        fromDay ? gte(labValues.testedOn, fromDay) : undefined,
      ),
    )
    .orderBy(asc(labValues.testedOn));
}

export async function getUnitPrefs(db: Db): Promise<UnitPrefs> {
  const [w, t, s] = await Promise.all([
    getSetting(db, 'weight_unit'),
    getSetting(db, 'temperature_unit'),
    getSetting(db, 'sugar_unit'),
  ]);
  return {
    weight: (w === 'lb' ? 'lb' : 'kg') as WeightUnit,
    temperature: (t === 'C' ? 'C' : 'F') as TempUnit,
    sugar: (s === 'mmol/L' ? 'mmol/L' : 'mg/dL') as SugarUnit,
  };
}

export { DEFAULT_UNITS };
