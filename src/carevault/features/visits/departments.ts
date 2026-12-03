import { and, desc, isNotNull, isNull, sql } from 'drizzle-orm';

import type { Db } from '@cv/db/client';
import { doctors, visits } from '@cv/db/schema';

/** Departments the user has already used (visits first, most used first, then doctors'). */
export async function listSavedDepartments(db: Db): Promise<string[]> {
  const [fromVisits, fromDoctors] = await Promise.all([
    db
      .select({ name: visits.department })
      .from(visits)
      .where(and(isNull(visits.deletedAt), isNotNull(visits.department)))
      .groupBy(visits.department)
      .orderBy(desc(sql`count(*)`)),
    db
      .select({ name: doctors.department })
      .from(doctors)
      .where(and(isNull(doctors.deletedAt), isNotNull(doctors.department)))
      .groupBy(doctors.department),
  ]);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const { name } of [...fromVisits, ...fromDoctors]) {
    const n = name?.trim();
    if (!n || seen.has(n.toLowerCase())) continue;
    seen.add(n.toLowerCase());
    out.push(n);
  }
  return out;
}
