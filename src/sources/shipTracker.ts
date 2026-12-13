/**
 * Ship tracker — reads ship movements out of the Telegram posts already on this phone.
 * The reading itself is in shipLogic.ts (pure, tested); this file only fetches the posts.
 */
import { getSourcesDb } from './client';
import { buildShipEvents, type PostInput, type ShipEvent } from './shipLogic';

/** How far back posts are read. Older movements say nothing about where a ship is now. */
export const SHIP_LOOKBACK_DAYS = 21;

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

export async function loadShipData(): Promise<ShipData> {
  const posts = await loadShipPosts();
  const input: PostInput[] = posts.map((p) => ({ ...p, text: readable(p.text) }));
  const events = buildShipEvents(input);
  return { events, posts: new Map(posts.map((p) => [p.id, p])), postCount: posts.length };
}
