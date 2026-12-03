import { addDays } from 'date-fns';

import type { Db } from '@cv/db/client';
import { tags } from '@cv/db/schema';
import { asc, isNull } from 'drizzle-orm';
import { toIsoDate } from '@cv/lib/dates';

import { listVisits } from './queries';
import type { VisitListItem } from './types';

/** Follow-ups due from today through the next `days` days, soonest first. */
export async function listUpcomingFollowUps(
  db: Db,
  profileId: string | null,
  days = 30,
  now: Date = new Date(),
): Promise<VisitListItem[]> {
  const rows = await listVisits(db, {
    profileId,
    followUpFrom: toIsoDate(now),
    followUpTo: toIsoDate(addDays(now, days)),
  });
  return rows.sort((a, b) => (a.followUpDate ?? '').localeCompare(b.followUpDate ?? ''));
}

export async function listTags(db: Db): Promise<{ id: string; name: string }[]> {
  return db
    .select({ id: tags.id, name: tags.name })
    .from(tags)
    .where(isNull(tags.deletedAt))
    .orderBy(asc(tags.name));
}

export interface MonthGroup<T> {
  heading: string;
  items: T[];
}

/** Groups already-sorted visits by month heading, preserving order. */
export function groupByMonth<T extends { visitDate: string }>(
  rows: T[],
  heading: (iso: string) => string,
): MonthGroup<T>[] {
  const groups: MonthGroup<T>[] = [];
  for (const r of rows) {
    const h = heading(r.visitDate);
    const last = groups[groups.length - 1];
    if (last && last.heading === h) last.items.push(r);
    else groups.push({ heading: h, items: [r] });
  }
  return groups;
}
