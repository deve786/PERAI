/**
 * Ship tracker — reads ship movements out of the Telegram posts already on this phone.
 * The reading itself is in shipLogic.ts (pure, tested); this file only fetches the posts.
 */
import { getSourcesDb } from './client';
import { finishShipEvents, readShipEvents, seedShipKeys, type PostInput, type ShipEvent } from './shipLogic';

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
  posts: Map<string, ShipPost>;
  postCount: number;
}

/** Posts read per batch before the screen gets a turn, so it never freezes. */
const BATCH = 40;
const breathe = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/**
 * What each post said, kept while the app is open: coming back to the page only reads new posts.
 * Keyed by the post and the list of names it was read with.
 */
const readCache = new Map<string, ShipEvent[]>();

async function readAll(
  posts: PostInput[],
  known: string[],
  tag: string,
  onProgress: (done: number) => void,
  offset: number
): Promise<ShipEvent[]> {
  const out: ShipEvent[] = [];
  for (let i = 0; i < posts.length; i++) {
    const p = posts[i];
    const key = `${tag}|${p.id}|${p.text.length}`;
    let events = readCache.get(key);
    if (!events) {
      events = readShipEvents(p, known);
      readCache.set(key, events);
    }
    out.push(...events);
    if (i % BATCH === BATCH - 1) {
      onProgress(offset + i + 1);
      await breathe();
    }
  }
  return out;
}

export async function loadShipData(onProgress?: (done: number, total: number) => void): Promise<ShipData> {
  const posts = await loadShipPosts();
  const input: PostInput[] = posts.map((p) => ({ ...p, text: readable(p.text) }));
  const total = input.length * 2;
  const progress = (done: number) => onProgress?.(done, total);
  // First pass finds names written with a prefix; the second also catches them written without.
  const seeds = seedShipKeys();
  const first = await readAll(input, seeds, 'seed', progress, 0);
  const known = [...new Set([...seeds, ...first.map((e) => e.shipKey)])].sort();
  const second = await readAll(input, known, known.join(','), progress, input.length);
  if (readCache.size > 40000) readCache.clear();
  await breathe();
  const events = finishShipEvents(second);
  return { events, posts: new Map(posts.map((p) => [p.id, p])), postCount: posts.length };
}
