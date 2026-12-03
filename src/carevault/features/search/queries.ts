import { sql } from 'drizzle-orm';

import type { Db } from '@cv/db/client';
import type { DocumentType } from '@cv/db/schema';

import { getSetting, setSetting } from '../settings/queries';
import { listVisits } from '../visits/queries';
import type { VisitListItem } from '../visits/types';
import { buildFtsQuery, HIT_END, HIT_START } from './query';

export interface SearchOptions {
  text: string;
  profileId?: string | null;
  docType?: DocumentType | null;
  /** 4-digit year, e.g. "2026". */
  year?: string | null;
  limit?: number;
}

export interface SearchResult {
  visit: VisitListItem;
  /** FTS snippet with HIT_START / HIT_END markers around the matches. */
  snippet: string;
}

/** Full-text search over visits (OP number, hospital, doctor, notes, tags, OCR text …). */
export async function searchVisits(db: Db, opts: SearchOptions): Promise<SearchResult[]> {
  const match = buildFtsQuery(opts.text);
  if (!match) return [];

  const hits = await db.all<{ id: string; snippet: string }>(sql`
    SELECT visit_id AS id,
           snippet(search_index, 1, ${HIT_START}, ${HIT_END}, '…', 14) AS snippet
    FROM search_index
    WHERE search_index MATCH ${match}
    ORDER BY rank
    LIMIT ${opts.limit ?? 200}`);
  if (hits.length === 0) return [];

  const rows = await listVisits(db, {
    ids: hits.map((h) => h.id),
    profileId: opts.profileId,
    docType: opts.docType,
    dateFrom: opts.year ? `${opts.year}-01-01` : undefined,
    dateTo: opts.year ? `${opts.year}-12-31` : undefined,
  });
  const byId = new Map(rows.map((r) => [r.id, r]));
  // Keep FTS relevance order; drop hits removed by the filters.
  return hits.flatMap((h) => {
    const visit = byId.get(h.id);
    return visit ? [{ visit, snippet: h.snippet }] : [];
  });
}

/** Distinct years that have visits, newest first (for the year quick filter). */
export async function listVisitYears(db: Db, profileId?: string | null): Promise<string[]> {
  const rows = await db.all<{ y: string }>(sql`
    SELECT DISTINCT substr(visit_date, 1, 4) AS y FROM visits
    WHERE deleted_at IS NULL ${profileId ? sql`AND profile_id = ${profileId}` : sql``}
    ORDER BY y DESC`);
  return rows.map((r) => r.y);
}

const MAX_RECENT = 8;

export async function getRecentSearches(db: Db): Promise<string[]> {
  try {
    const parsed: unknown = JSON.parse(await getSetting(db, 'recent_searches'));
    return Array.isArray(parsed) ? parsed.filter((s): s is string => typeof s === 'string') : [];
  } catch {
    return [];
  }
}

export async function addRecentSearch(db: Db, text: string): Promise<void> {
  const t = text.trim();
  if (!t) return;
  const current = await getRecentSearches(db);
  const next = [t, ...current.filter((s) => s.toLowerCase() !== t.toLowerCase())].slice(
    0,
    MAX_RECENT,
  );
  await setSetting(db, 'recent_searches', JSON.stringify(next));
}

export async function clearRecentSearches(db: Db): Promise<void> {
  await setSetting(db, 'recent_searches', '[]');
}
