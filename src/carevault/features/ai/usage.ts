import { and, eq, isNotNull, isNull } from 'drizzle-orm';

import type { Db } from '@cv/db/client';
import { aiJobs } from '@cv/db/schema';

import { supabase } from './session';

export interface UsageRow {
  provider: string;
  model: string;
  readsToday: number;
  readsMonth: number;
  inToday: number;
  outToday: number;
  inMonth: number;
  outMonth: number;
}

interface ServerRow {
  provider: string;
  model: string;
  reads_today: number;
  reads_month: number;
  in_today: number | string;
  out_today: number | string;
  in_month: number | string;
  out_month: number | string;
}

/** Per-model usage from the server (reads and tokens); null when offline or not set up. */
export async function fetchServerUsage(): Promise<UsageRow[] | null> {
  const sb = supabase();
  if (!sb) return null;
  const { data: s } = await sb.auth.getSession();
  if (!s.session) return null;
  const { data, error } = await sb.rpc('my_usage');
  if (error || !Array.isArray(data)) return null;
  return (data as ServerRow[]).map((r) => ({
    provider: r.provider,
    model: r.model,
    readsToday: r.reads_today,
    readsMonth: r.reads_month,
    inToday: Number(r.in_today),
    outToday: Number(r.out_today),
    inMonth: Number(r.in_month),
    outMonth: Number(r.out_month),
  }));
}

/** Reads recorded on this phone (works offline; no token counts). */
export async function localUsage(db: Db, now: Date = new Date()): Promise<UsageRow[]> {
  const rows = await db
    .select({ model: aiJobs.model, at: aiJobs.finishedAt })
    .from(aiJobs)
    .where(and(eq(aiJobs.status, 'done'), isNull(aiJobs.deletedAt), isNotNull(aiJobs.model)));
  const today = now.toISOString().slice(0, 10);
  const monthAgo = now.getTime() - 30 * 86_400_000;
  const by = new Map<string, UsageRow>();
  for (const r of rows) {
    const [provider, ...rest] = (r.model ?? '').split(':');
    const model = rest.join(':');
    if (!provider || !model) continue;
    const row = by.get(r.model as string) ?? {
      provider,
      model,
      readsToday: 0,
      readsMonth: 0,
      inToday: 0,
      outToday: 0,
      inMonth: 0,
      outMonth: 0,
    };
    if (r.at && new Date(r.at).getTime() >= monthAgo) row.readsMonth++;
    if (r.at?.slice(0, 10) === today) row.readsToday++;
    by.set(r.model as string, row);
  }
  return [...by.values()];
}

/** Keeps only rows of providers that are still offered (old Claude usage is not shown). */
export function onlyOffered(rows: UsageRow[], offered: readonly string[]): UsageRow[] {
  return rows.filter((r) => offered.includes(r.provider));
}

export function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

/** Totals per provider, summed over its models. */
export function totalsByProvider(rows: UsageRow[]): UsageRow[] {
  const by = new Map<string, UsageRow>();
  for (const r of rows) {
    const t = by.get(r.provider) ?? {
      provider: r.provider,
      model: '',
      readsToday: 0,
      readsMonth: 0,
      inToday: 0,
      outToday: 0,
      inMonth: 0,
      outMonth: 0,
    };
    t.readsToday += r.readsToday;
    t.readsMonth += r.readsMonth;
    t.inToday += r.inToday;
    t.outToday += r.outToday;
    t.inMonth += r.inMonth;
    t.outMonth += r.outMonth;
    by.set(r.provider, t);
  }
  return [...by.values()];
}
