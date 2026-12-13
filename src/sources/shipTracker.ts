/**
 * Ship tracker — reads ship movements out of the Telegram posts already on this phone.
 * The reading itself is in shipLogic.ts (pure, tested); this file keeps the results.
 *
 * Each post is read once, when it arrives, and its movements are saved in `ship_events`. The page
 * only reads that table, so it opens at once however many posts there are. A post is read again
 * only when its text changes (a photo's text arrives later) or the reading rules change.
 */
import { getSourcesDb } from './client';
import {
  applyShipOverrides,
  finishShipEvents,
  readShipEvents,
  SHIP_PARSER_VERSION,
  seedShipKeys,
  type PostInput,
  type ShipEvent,
  type ShipOverride,
} from './shipLogic';

/** How far back posts are kept. Older movements say nothing about where a ship is now. */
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

const cutoffIso = (days = SHIP_LOOKBACK_DAYS) => new Date(Date.now() - days * 864e5).toISOString();

// ---------------------------------------------------------------- tables

let tablesReady: Promise<void> | null = null;

/** Creates the tables once. When the reading rules have changed, the old results are cleared to be read again. */
function ensureTables(): Promise<void> {
  if (!tablesReady) {
    tablesReady = (async () => {
      const db = await getSourcesDb();
      await db.execAsync(`
        DROP TABLE IF EXISTS ship_cache;
        CREATE TABLE IF NOT EXISTS ship_events (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          message_id TEXT NOT NULL,
          ship_key TEXT NOT NULL,
          ship_name TEXT NOT NULL,
          kind TEXT NOT NULL,
          port TEXT NOT NULL,
          to_port TEXT,
          at TEXT,
          time_known INTEGER NOT NULL DEFAULT 0,
          posted_at TEXT NOT NULL,
          channel TEXT NOT NULL,
          snippet TEXT NOT NULL,
          source TEXT NOT NULL DEFAULT 'rule'
        );
        CREATE INDEX IF NOT EXISTS idx_ship_events_message ON ship_events(message_id);
        CREATE INDEX IF NOT EXISTS idx_ship_events_posted ON ship_events(posted_at);
        CREATE TABLE IF NOT EXISTS ship_posts_done (
          message_id TEXT PRIMARY KEY,
          text_len INTEGER NOT NULL,
          posted_at TEXT NOT NULL,
          processed_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_ship_done_posted ON ship_posts_done(posted_at);
        CREATE TABLE IF NOT EXISTS ship_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS ship_overrides (
          key TEXT PRIMARY KEY,
          kind TEXT NOT NULL,
          target TEXT,
          target_name TEXT,
          name TEXT
        );
      `);
      const row = await db.getFirstAsync<{ value: string }>("SELECT value FROM ship_meta WHERE key = 'parser_version'");
      if (row?.value !== String(SHIP_PARSER_VERSION)) {
        await db.execAsync('DELETE FROM ship_events; DELETE FROM ship_posts_done;');
        await db.runAsync("INSERT OR REPLACE INTO ship_meta (key, value) VALUES ('parser_version', ?)", [String(SHIP_PARSER_VERSION)]);
      }
    })().catch((err) => {
      tablesReady = null;
      throw err;
    });
  }
  return tablesReady;
}

// ---------------------------------------------------------------- reading new posts

export interface ShipProcessResult {
  /** Posts read in this run. */
  processed: number;
  /** Posts still waiting (a capped run leaves some for next time). */
  remaining: number;
  /** Whether anything saved changed, so the page should load again. */
  changed: boolean;
}

interface PendingRow {
  id: string;
  message_text: string;
  message_date: string;
  channel_name: string | null;
  text_len: number;
}

/** Posts read per batch before the screen gets a turn, so it never freezes. */
const BATCH = 40;
const breathe = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** Names that have turned up often enough in earlier posts to be recognised without a prefix. */
async function learnedKeys(): Promise<string[]> {
  const db = await getSourcesDb();
  const rows = await db.getAllAsync<{ ship_key: string }>(
    'SELECT ship_key FROM ship_events GROUP BY ship_key HAVING COUNT(*) >= 5 AND LENGTH(ship_key) >= 5'
  );
  return rows.map((r) => r.ship_key);
}

let running: Promise<ShipProcessResult> | null = null;

/**
 * Reads the posts that have not been read yet (or whose text changed) and saves what they say.
 * One run at a time: a second call while one is running waits for it and returns its result.
 * `maxPosts` caps a run, for the background where time is short; the rest wait for next time.
 */
export function processNewShipPosts(options: { onProgress?: (done: number, total: number) => void; maxPosts?: number } = {}): Promise<ShipProcessResult> {
  if (!running) {
    running = run(options).finally(() => {
      running = null;
    });
  }
  return running;
}

async function run({ onProgress, maxPosts }: { onProgress?: (done: number, total: number) => void; maxPosts?: number }): Promise<ShipProcessResult> {
  await ensureTables();
  const db = await getSourcesDb();
  const cutoff = cutoffIso();
  let changed = false;

  // Forget what has gone out of the window.
  const pruned = await db.runAsync('DELETE FROM ship_events WHERE posted_at < ?', [cutoff]);
  await db.runAsync('DELETE FROM ship_posts_done WHERE posted_at < ?', [cutoff]);
  if (pruned.changes > 0) changed = true;

  // Newest first, so the latest news is read before anything else when a run is capped.
  const pending = await db.getAllAsync<PendingRow>(
    `SELECT m.id AS id, m.message_text AS message_text, m.message_date AS message_date, m.channel_name AS channel_name,
            LENGTH(m.message_text) AS text_len
       FROM telegram_messages m
       LEFT JOIN ship_posts_done d ON d.message_id = m.id
      WHERE m.deleted = 0 AND m.message_text IS NOT NULL AND m.message_text != '' AND m.message_date >= ?
        AND (d.message_id IS NULL OR d.text_len != LENGTH(m.message_text))
      ORDER BY m.message_date DESC`,
    [cutoff]
  );
  const batchRows = maxPosts ? pending.slice(0, maxPosts) : pending;
  if (batchRows.length === 0) return { processed: 0, remaining: 0, changed };

  const posts: PostInput[] = batchRows.map((r) => ({
    id: r.id,
    text: readable(r.message_text),
    postedAt: r.message_date,
    channel: r.channel_name ?? 'Telegram',
  }));
  const total = posts.length * 2;

  const readAll = async (known: string[], offset: number) => {
    const out: ShipEvent[][] = [];
    for (let i = 0; i < posts.length; i++) {
      out.push(readShipEvents(posts[i], known));
      if (i % BATCH === BATCH - 1) {
        onProgress?.(offset + i + 1, total);
        await breathe();
      }
    }
    return out;
  };

  // First read with the names already known; names that turn up often in this batch are then
  // known too, so a second read catches them written without a prefix.
  const seeds = seedShipKeys();
  const learned = await learnedKeys();
  let known = [...new Set([...seeds, ...learned])].sort();
  let results = await readAll(known, 0);
  const seen = new Map<string, number>();
  for (const list of results) for (const e of list) seen.set(e.shipKey, (seen.get(e.shipKey) ?? 0) + 1);
  const extended = [...new Set([...known, ...[...seen].filter(([k, n]) => n >= 5 && k.length >= 5).map(([k]) => k)])].sort();
  if (extended.length !== known.length) {
    known = extended;
    results = await readAll(known, posts.length);
  }

  // Save, a batch at a time, in one transaction each.
  const now = new Date().toISOString();
  for (let start = 0; start < posts.length; start += 100) {
    await db.withTransactionAsync(async () => {
      for (let i = start; i < Math.min(start + 100, posts.length); i++) {
        const post = posts[i];
        await db.runAsync('DELETE FROM ship_events WHERE message_id = ?', [post.id]);
        for (const e of results[i]) {
          await db.runAsync(
            `INSERT INTO ship_events (message_id, ship_key, ship_name, kind, port, to_port, at, time_known, posted_at, channel, snippet, source)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [post.id, e.shipKey, e.shipName, e.kind, e.port, e.toPort ?? null, e.at, e.timeKnown ? 1 : 0, e.postedAt, e.channel, e.snippet, e.source]
          );
        }
        await db.runAsync(
          'INSERT OR REPLACE INTO ship_posts_done (message_id, text_len, posted_at, processed_at) VALUES (?, ?, ?, ?)',
          [post.id, batchRows[i].text_len, post.postedAt, now]
        );
        if (results[i].length > 0) changed = true;
      }
    });
    await breathe();
  }
  onProgress?.(total, total);
  return { processed: posts.length, remaining: pending.length - batchRows.length, changed };
}

// ---------------------------------------------------------------- what the page shows

export interface ShipData {
  events: ShipEvent[];
  /** Posts from the last 60 days that have been read. */
  postCount: number;
  /** Corrections the user made, so hidden ships can be listed and brought back. */
  overrides: ShipOverride[];
}

interface EventRow {
  message_id: string;
  ship_key: string;
  ship_name: string;
  kind: ShipEvent['kind'];
  port: string;
  to_port: string | null;
  at: string | null;
  time_known: number;
  posted_at: string;
  channel: string;
  snippet: string;
  source: 'rule' | 'ai';
}

export async function loadShipOverrides(): Promise<ShipOverride[]> {
  await ensureTables();
  const db = await getSourcesDb();
  const rows = await db.getAllAsync<{ key: string; kind: 'merge' | 'hide'; target: string | null; target_name: string | null; name: string | null }>(
    'SELECT key, kind, target, target_name, name FROM ship_overrides'
  );
  return rows.map((r) => ({ key: r.key, kind: r.kind, target: r.target, targetName: r.target_name, name: r.name }));
}

/** The saved movements, grouped by ship and with the user's corrections applied. Fast: nothing is read from posts. */
export async function loadShipData(): Promise<ShipData> {
  await ensureTables();
  const db = await getSourcesDb();
  const cutoff = cutoffIso();
  const rows = await db.getAllAsync<EventRow>(
    `SELECT message_id, ship_key, ship_name, kind, port, to_port, at, time_known, posted_at, channel, snippet, source
       FROM ship_events WHERE posted_at >= ? ORDER BY posted_at ASC`,
    [cutoff]
  );
  const raw: ShipEvent[] = rows.map((r) => ({
    shipKey: r.ship_key,
    shipName: r.ship_name,
    kind: r.kind,
    port: r.port,
    toPort: r.to_port,
    at: r.at,
    timeKnown: r.time_known === 1,
    messageId: r.message_id,
    postedAt: r.posted_at,
    channel: r.channel,
    snippet: r.snippet,
    source: r.source,
  }));
  const overrides = await loadShipOverrides();
  const events = applyShipOverrides(finishShipEvents(raw), overrides);
  const done = await db.getFirstAsync<{ c: number }>('SELECT COUNT(*) AS c FROM ship_posts_done WHERE posted_at >= ?', [cutoff]);
  return { events, postCount: done?.c ?? 0, overrides };
}

// ---------------------------------------------------------------- corrections

/** "Same ship as…": every report of `key` now counts for `target`, past and future. */
export async function mergeShip(key: string, name: string, target: string, targetName: string): Promise<void> {
  await ensureTables();
  const db = await getSourcesDb();
  await db.runAsync('INSERT OR REPLACE INTO ship_overrides (key, kind, target, target_name, name) VALUES (?, ?, ?, ?, ?)', [
    key,
    'merge',
    target,
    targetName,
    name,
  ]);
}

/** "Not a ship": hides it, past and future reports alike. */
export async function hideShip(key: string, name: string): Promise<void> {
  await ensureTables();
  const db = await getSourcesDb();
  await db.runAsync('INSERT OR REPLACE INTO ship_overrides (key, kind, target, target_name, name) VALUES (?, ?, NULL, NULL, ?)', [
    key,
    'hide',
    name,
  ]);
}

/** Takes a correction back (Undo, or bringing a hidden ship back). */
export async function removeShipOverride(key: string): Promise<void> {
  await ensureTables();
  const db = await getSourcesDb();
  await db.runAsync('DELETE FROM ship_overrides WHERE key = ?', [key]);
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
