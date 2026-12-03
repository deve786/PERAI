import { sql } from 'drizzle-orm';

import type { Db } from '@cv/db/client';

export interface VisitStats {
  visitCount: number;
  lastVisitDate: string | null;
  /** Most recent non-empty OP number used at this hospital / with this doctor. */
  latestOpNumber: string | null;
}

/**
 * Per-hospital or per-doctor visit statistics, optionally limited to one profile.
 * `column` is a fixed union (never user input), so interpolating it raw is safe.
 */
export async function visitStatsBy(
  db: Db,
  column: 'hospital_id' | 'doctor_id',
  profileId?: string | null,
): Promise<Map<string, VisitStats>> {
  const col = sql.raw(column);
  const profileCond = profileId ? sql`AND profile_id = ${profileId}` : sql``;

  const counts = await db.all<{ id: string; n: number; last: string | null }>(sql`
    SELECT ${col} AS id, count(*) AS n, max(visit_date) AS last
    FROM visits
    WHERE deleted_at IS NULL AND ${col} IS NOT NULL ${profileCond}
    GROUP BY ${col}`);

  const ops = await db.all<{ id: string; op: string }>(sql`
    SELECT id, op FROM (
      SELECT ${col} AS id, op_number AS op,
        ROW_NUMBER() OVER (PARTITION BY ${col} ORDER BY visit_date DESC, created_at DESC) AS rn
      FROM visits
      WHERE deleted_at IS NULL AND ${col} IS NOT NULL
        AND op_number IS NOT NULL AND op_number <> '' ${profileCond}
    ) WHERE rn = 1`);

  const opById = new Map(ops.map((o) => [o.id, o.op]));
  return new Map(
    counts.map((c) => [
      c.id,
      { visitCount: c.n, lastVisitDate: c.last, latestOpNumber: opById.get(c.id) ?? null },
    ]),
  );
}

export const EMPTY_STATS: VisitStats = { visitCount: 0, lastVisitDate: null, latestOpNumber: null };
