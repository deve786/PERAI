import { format, subDays } from 'date-fns';
import { and, desc, eq, gte, inArray, isNull } from 'drizzle-orm';

import type { Db } from '@cv/db/client';
import {
  doctors,
  hospitals,
  labValues,
  medicines,
  profiles,
  visits,
  type VitalType,
} from '@cv/db/schema';
import { findLabTest } from '@cv/db/seeds/labTests';
import { formatDisplayDate } from '@cv/lib/dates';

import { toChartValue } from '../labs/core';
import { labSeries } from '../labs/queries';
import { foodText } from '../medicines/dosePlan';
import { formatVital, statsOf, VITAL_META, DEFAULT_UNITS } from '../vitals/model';
import { listVitals } from '../vitals/queries';
import { ageFrom, type SummaryData, type SummaryOptions } from './model';

export async function loadSummaryData(
  db: Db,
  profileId: string,
  o: SummaryOptions,
  extra: { notes: string; questions: string[] },
): Promise<SummaryData> {
  const p = await db.select().from(profiles).where(eq(profiles.id, profileId)).get();
  const meds = await db
    .select()
    .from(medicines)
    .where(
      and(
        eq(medicines.profileId, profileId),
        isNull(medicines.deletedAt),
        eq(medicines.status, 'active'),
      ),
    );
  const visitRows = await db
    .select({ v: visits, hospital: hospitals.name, doctor: doctors.name })
    .from(visits)
    .leftJoin(hospitals, eq(hospitals.id, visits.hospitalId))
    .leftJoin(doctors, eq(doctors.id, visits.doctorId))
    .where(and(eq(visits.profileId, profileId), isNull(visits.deletedAt)))
    .orderBy(desc(visits.visitDate))
    .limit(o.visitCount);
  const yearAgo = format(subDays(new Date(), 365), 'yyyy-MM-dd');
  const abnormal = await db
    .select()
    .from(labValues)
    .where(
      and(
        eq(labValues.profileId, profileId),
        isNull(labValues.deletedAt),
        gte(labValues.testedOn, yearAgo),
        inArray(labValues.flag, ['low', 'high', 'abnormal']),
      ),
    )
    .orderBy(desc(labValues.testedOn));

  const trends: SummaryData['trends'] = [];
  for (const key of o.trendKeys) {
    const rows = (await labSeries(db, profileId, key)).filter((r) => r.valueNumeric !== null);
    if (rows.length < 2) continue;
    trends.push({
      name: findLabTest(key)?.name ?? rows[0].testNameRaw,
      unit: rows[rows.length - 1].unit,
      points: rows.map((r) => ({
        date: format(new Date(`${r.testedOn}T00:00:00`), 'MMM yy'),
        value: toChartValue(r.testCode, r.unit, r.valueNumeric as number),
      })),
    });
  }

  const since = subDays(new Date(), 30).toISOString();
  const vitalsOut: SummaryData['vitals'] = [];
  for (const t of ['bp', 'sugar', 'weight', 'spo2', 'pulse'] as VitalType[]) {
    const rows = await listVitals(db, profileId, t, since);
    if (!rows.length) continue;
    const last = rows[rows.length - 1];
    const s = statsOf(rows);
    vitalsOut.push({
      label: VITAL_META[t].label,
      latest: formatVital(t, last.value1, last.value2, DEFAULT_UNITS),
      average:
        t === 'bp'
          ? `${Math.round(s.avg1 ?? 0)}/${Math.round(s.avg2 ?? 0)}`
          : s.avg1 !== null
            ? String(s.avg1)
            : null,
    });
  }

  return {
    generatedOn: formatDisplayDate(format(new Date(), 'yyyy-MM-dd')),
    profile: {
      name: p?.name ?? '',
      age: ageFrom(p?.dob ?? null),
      sex: p?.gender ?? null,
      bloodGroup: p?.bloodGroup ?? null,
      allergies: p?.allergies ?? null,
      conditions: p?.chronicConditions ?? null,
      phone: p?.phone ?? null,
    },
    medicines: meds.map((m) => ({
      name: m.name,
      strength: m.strength,
      pattern: m.frequencyPattern,
      food: foodText(m.foodTiming) || null,
      since: m.startDate ? formatDisplayDate(m.startDate) : null,
      sos: m.isSos,
    })),
    visits: visitRows.map((r) => ({
      date: formatDisplayDate(r.v.visitDate),
      hospital: r.hospital,
      doctor: r.doctor,
      department: r.v.department,
      diagnosis: r.v.diagnosis,
    })),
    abnormalLabs: abnormal.map((l) => ({
      date: formatDisplayDate(l.testedOn),
      test: l.testNameRaw,
      value: `${l.valueNumeric ?? l.valueText ?? ''} ${l.unit ?? ''}`.trim(),
      range:
        l.refText ??
        (l.refLow !== null || l.refHigh !== null ? `${l.refLow ?? ''} - ${l.refHigh ?? ''}` : null),
      flag: l.flag === 'high' ? 'High' : l.flag === 'low' ? 'Low' : 'Abnormal',
    })),
    trends,
    vitals: vitalsOut,
    notes: extra.notes,
    questions: extra.questions,
  };
}
