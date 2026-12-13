/**
 * Ship tracker — reads ship movements out of the Telegram posts already on this phone.
 * The reading itself is in shipLogic.ts (pure, tested); this file only fetches the posts.
 */
import { getSourcesDb } from './client';
import { finishShipEvents, readShipEvents, SHIP_PARSER_VERSION, seedShipKeys, type PostInput, type ShipEvent } from './shipLogic';

/** How far back posts are read. Older movements say nothing about where a ship is now. */
export const SHIP_LOOKBACK_DAYS = 60;

export interface ShipPost {
  id: string;
  text: string;
  postedAt: string;
  channel: string;
}

/** Strips the markers sync adds around photo and document text, keeping the text itself. */
function readable(text: string): string {
  return text
    .replace(/\[(?:Extracted Poster\/Image Text|Extracted Document[^\]]*)\]:?/gi, '\n')
    .replace(/\[(?:Photo|Document)[^\]]*\]/gi, ' ');
}

export async function loadShipPosts(days = SHIP_LOOKBACK_DAYS): Promise<ShipPost[]> {
  const db = await getSourcesDb();
  const since = new Date(Date.now() - days * 864e5).toISOString();
  const rows = await db.getAllAsync<{ id: string; message_text: string | null; message_date: string; channel_name: string | null }>(
    `SELECT id, message_text, message_date, channel_name
       FROM telegram_messages
      WHERE deleted = 0 AND message_text IS NOT NULL AND message_text != '' AND message_date >= ?
      ORDER BY message_date ASC`,
    [since]
  );
  return rows.map((r) => ({ id: r.id, text: r.message_text ?? '', postedAt: r.message_date, channel: r.channel_name ?? 'Telegram' }));
}

export interface ShipData {
  events: ShipEvent[];
  postCount: number;
  /** When these results were worked out (ISO). */
  builtAt: string;
}

/** One cheap look at the posts: when it is the same as last time, nothing needs reading again. */
async function signatureOf(days = SHIP_LOOKBACK_DAYS): Promise<{ signature: string; postCount: number }> {
  const db = await getSourcesDb();
  const since = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
  const row = await db.getFirstAsync<{ c: number; last: string | null; first: string | null; chars: number | null }>(
    `SELECT COUNT(*) AS c, MAX(message_date) AS last, MIN(message_date) AS first, SUM(LENGTH(message_text)) AS chars
       FROM telegram_messages
      WHERE deleted = 0 AND message_text IS NOT NULL AND message_text != '' AND substr(message_date, 1, 10) >= ?`,
    [since]
  );
  return { signature: `${SHIP_PARSER_VERSION}|${row?.c ?? 0}|${row?.first ?? ''}|${row?.last ?? ''}|${row?.chars ?? 0}`, postCount: row?.c ?? 0 };
}

async function ensureCacheTable() {
  const db = await getSourcesDb();
  await db.execAsync(
    'CREATE TABLE IF NOT EXISTS ship_cache (id INTEGER PRIMARY KEY CHECK (id = 1), signature TEXT NOT NULL, post_count INTEGER NOT NULL, built_at TEXT NOT NULL, events TEXT NOT NULL)'
  );
  return db;
}

/** What was worked out last time, shown at once. Null when nothing is saved or the rules have changed. */
export async function loadSavedShipData(): Promise<(ShipData & { signature: string }) | null> {
  try {
    const db = await ensureCacheTable();
    const row = await db.getFirstAsync<{ signature: string; post_count: number; built_at: string; events: string }>(
      'SELECT signature, post_count, built_at, events FROM ship_cache WHERE id = 1'
    );
    if (!row || !row.signature.startsWith(`${SHIP_PARSER_VERSION}|`)) return null;
    return { signature: row.signature, postCount: row.post_count, builtAt: row.built_at, events: JSON.parse(row.events) as ShipEvent[] };
  } catch {
    return null;
  }
}

/** Is the saved result still the answer for the posts on the phone? */
export async function savedShipDataIsCurrent(saved: { signature: string } | null): Promise<boolean> {
  if (!saved) return false;
  try {
    return (await signatureOf()).signature === saved.signature;
  } catch {
    return false;
  }
}

/** Posts read per batch before the screen gets a turn, so it never freezes. */
const BATCH = 40;
const breathe = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

async function readAll(
  posts: PostInput[],
  known: string[],
  onProgress: (done: number) => void,
  offset: number
): Promise<ShipEvent[]> {
  const out: ShipEvent[] = [];
  for (let i = 0; i < posts.length; i++) {
    out.push(...readShipEvents(posts[i], known));
    if (i % BATCH === BATCH - 1) {
      onProgress(offset + i + 1);
      await breathe();
    }
  }
  return out;
}

/** Reads the posts and saves the result, for the next time the page opens. */
export async function buildShipData(onProgress?: (done: number, total: number) => void): Promise<ShipData> {
  const { signature, postCount } = await signatureOf();
  const posts = await loadShipPosts();
  const input: PostInput[] = posts.map((p) => ({ ...p, text: readable(p.text) }));
  const total = input.length * 2;
  const progress = (done: number) => onProgress?.(done, total);
  // First pass finds names written with a prefix; the second also catches them written without.
  const seeds = seedShipKeys();
  const first = await readAll(input, seeds, progress, 0);
  const seen = new Map<string, number>();
  for (const e of first) seen.set(e.shipKey, (seen.get(e.shipKey) ?? 0) + 1);
  const known = [...new Set([...seeds, ...[...seen].filter(([k, n]) => n >= 5 && k.length >= 5).map(([k]) => k)])].sort();
  const second = await readAll(input, known, progress, input.length);
  await breathe();
  const events = finishShipEvents(second);
  const builtAt = new Date().toISOString();
  try {
    const db = await ensureCacheTable();
    await db.runAsync(
      'INSERT OR REPLACE INTO ship_cache (id, signature, post_count, built_at, events) VALUES (1, ?, ?, ?, ?)',
      [signature, postCount, builtAt, JSON.stringify(events)]
    );
  } catch {
    // Saving is a convenience; the result is still shown.
  }
  return { events, postCount, builtAt };
}

/** The whole post a movement was read from, fetched only when it is opened. */
export async function loadShipPost(id: string): Promise<ShipPost | null> {
  try {
    const db = await getSourcesDb();
    const r = await db.getFirstAsync<{ id: string; message_text: string | null; message_date: string; channel_name: string | null }>(
      'SELECT id, message_text, message_date, channel_name FROM telegram_messages WHERE id = ?',
      [id]
    );
    return r ? { id: r.id, text: r.message_text ?? '', postedAt: r.message_date, channel: r.channel_name ?? 'Telegram' } : null;
  } catch {
    return null;
  }
}
