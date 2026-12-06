import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { getSourcesDb, uuid } from './client';
import {
  alertText,
  inWindow,
  shouldAlert,
  matchesKeyword,
  normalizeKeyword,
  snippetAround,
  whereFound,
  type FoundIn,
} from './keywordLogic';

/** Notification data for a keyword alert; tapping one opens the alerts screen. */
export const KEYWORD_NOTIFICATION = 'telegram-keyword';
const CHANNEL_ID = 'telegram-keywords';

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS telegram_keywords (
    id TEXT PRIMARY KEY NOT NULL,
    keyword TEXT NOT NULL UNIQUE COLLATE NOCASE,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS telegram_keyword_hits (
    id TEXT PRIMARY KEY NOT NULL,
    message_row_id TEXT NOT NULL,
    keyword TEXT NOT NULL COLLATE NOCASE,
    found_in TEXT NOT NULL,
    matched_at TEXT NOT NULL,
    seen INTEGER NOT NULL DEFAULT 0,
    UNIQUE(message_row_id, keyword)
  );
  CREATE INDEX IF NOT EXISTS idx_keyword_hits_keyword ON telegram_keyword_hits (keyword);
`;

/** Tell the server (if server alerts are on) that the keywords changed. */
function notifyServer() {
  void import('./serverPush').then((m) => m.scheduleWatchSync()).catch(() => {});
}

let migrated = false;

async function ready() {
  const db = await getSourcesDb();
  await db.execAsync(SCHEMA);
  if (!migrated) {
    // Keywords made before windows existed have neither: they watch everything.
    const cols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(telegram_keywords)');
    if (!cols.some((c) => c.name === 'starts_at')) await db.execAsync('ALTER TABLE telegram_keywords ADD COLUMN starts_at TEXT');
    if (!cols.some((c) => c.name === 'ends_at')) await db.execAsync('ALTER TABLE telegram_keywords ADD COLUMN ends_at TEXT');
    // Keywords made before they could be switched off are all on.
    if (!cols.some((c) => c.name === 'enabled')) await db.execAsync('ALTER TABLE telegram_keywords ADD COLUMN enabled INTEGER NOT NULL DEFAULT 1');
    migrated = true;
  }
  return db;
}

export interface Keyword {
  id: string;
  keyword: string;
  created_at: string;
  /** When watching starts; null for no start limit. */
  starts_at: string | null;
  /** When watching stops; null for "from now on", with no end. */
  ends_at: string | null;
  /** 1 while it is being watched; 0 when switched off (kept, so it need not be typed again). */
  enabled: number;
}

const windowOf = (k: Keyword) => ({ startsAt: k.starts_at, endsAt: k.ends_at });

export interface KeywordHit {
  id: string;
  keyword: string;
  foundIn: FoundIn;
  matchedAt: string;
  seen: boolean;
  messageRowId: string;
  channelName: string;
  messageDate: string;
  messageText: string;
  mediaType: string | null;
  mediaPath: string | null;
}

export async function listKeywords(): Promise<Keyword[]> {
  const db = await ready();
  return db.getAllAsync<Keyword>('SELECT * FROM telegram_keywords ORDER BY keyword COLLATE NOCASE');
}

/**
 * Add keywords, each watched over the same window. Posts already saved inside
 * the window show up straight away, without an alert.
 */
export async function addKeywords(
  words: string[],
  window: { startsAt: string | null; endsAt: string | null } = { startsAt: new Date().toISOString(), endsAt: null }
): Promise<number> {
  const db = await ready();
  const now = new Date().toISOString();
  let added = 0;
  for (const raw of words) {
    const keyword = normalizeKeyword(raw);
    if (!keyword) continue;
    const res = await db.runAsync(
      'INSERT OR IGNORE INTO telegram_keywords (id, keyword, created_at, starts_at, ends_at) VALUES (?, ?, ?, ?, ?)',
      [uuid(), keyword, now, window.startsAt, window.endsAt]
    );
    added += res.changes;
  }
  if (added > 0) await scanTelegramKeywords({ notify: false });
  notifyServer();
  return added;
}

/**
 * Switch a keyword off or on without deleting it. Off: no matching and no alerts, here or on the
 * server. On again: posts already saved that match are listed quietly (no flood of alerts); only
 * new posts alert from then on.
 */
export async function setKeywordEnabled(keyword: string, enabled: boolean): Promise<void> {
  const db = await ready();
  await db.runAsync('UPDATE telegram_keywords SET enabled = ? WHERE keyword = ?', [enabled ? 1 : 0, keyword]);
  if (enabled) await scanTelegramKeywords({ notify: false });
  notifyServer();
}

/** Change when a keyword is watched; its matches are worked out again for the new dates. */
export async function updateKeywordWindow(
  keyword: string,
  window: { startsAt: string | null; endsAt: string | null }
): Promise<void> {
  const db = await ready();
  await db.runAsync('UPDATE telegram_keywords SET starts_at = ?, ends_at = ? WHERE keyword = ?', [
    window.startsAt,
    window.endsAt,
    keyword,
  ]);
  await db.runAsync('DELETE FROM telegram_keyword_hits WHERE keyword = ?', [keyword]);
  await scanTelegramKeywords({ notify: false });
  notifyServer();
}

export async function removeKeyword(keyword: string): Promise<void> {
  const db = await ready();
  await db.runAsync('DELETE FROM telegram_keywords WHERE keyword = ?', [keyword]);
  await db.runAsync('DELETE FROM telegram_keyword_hits WHERE keyword = ?', [keyword]);
  notifyServer();
}

/**
 * Look through saved Telegram posts for keywords they have not been matched
 * with yet. Run after every sync and after a photo or PDF is read, so text
 * found later in an image or a document is caught too.
 */
export async function scanTelegramKeywords(opts: { notify: boolean } = { notify: true }): Promise<number> {
  const db = await ready();
  const keywords = await db.getAllAsync<Keyword>('SELECT * FROM telegram_keywords WHERE enabled = 1');
  if (keywords.length === 0) return 0;

  const now = new Date().toISOString();
  const fresh: AlertCandidate[] = [];
  let found = 0;

  for (const k of keywords) {
    const like = `%${k.keyword.toLowerCase()}%`;
    // A rough cut in SQL, then the exact check (which ignores links) here.
    const rows = await db.getAllAsync<{
      id: string;
      message_text: string | null;
      message_date: string;
      channel_name: string | null;
      channel_id: string;
      message_id: number;
      channel_username: string | null;
    }>(
      `SELECT m.id, m.message_text, m.message_date, m.channel_name, m.channel_id, m.message_id, c.channel_username
       FROM telegram_messages m
       LEFT JOIN telegram_channels c ON c.id = m.channel_id
       WHERE m.deleted = 0
         AND lower(m.message_text) LIKE ?
         AND NOT EXISTS (
           SELECT 1 FROM telegram_keyword_hits h WHERE h.message_row_id = m.id AND h.keyword = ?
         )`,
      [like, k.keyword]
    );
    for (const row of rows) {
      if (!matchesKeyword(row.message_text, k.keyword)) continue;
      // Outside the dates this keyword is watched for: not a match.
      if (!inWindow(row.message_date, windowOf(k))) continue;
      const foundIn = whereFound(row.message_text, k.keyword);
      const hitId = uuid();
      const res = await db.runAsync(
        `INSERT OR IGNORE INTO telegram_keyword_hits (id, message_row_id, keyword, found_in, matched_at, seen)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [hitId, row.id, k.keyword, foundIn, now, opts.notify ? 0 : 1]
      );
      if (res.changes === 0) continue;
      found += 1;
      if (opts.notify && shouldAlert(row.message_date, k.created_at, windowOf(k))) {
        fresh.push({
          hitId,
          keyword: k.keyword,
          channel: row.channel_name || row.channel_id,
          snippet: snippetAround(row.message_text, k.keyword, 50),
          foundIn,
          handle: (row.channel_username ?? '').replace(/^@/, '').toLowerCase(),
          messageId: row.message_id,
        });
      }
    }
  }

  if (fresh.length > 0) await ringAlert(fresh);
  return found;
}

interface AlertCandidate {
  hitId: string;
  keyword: string;
  channel: string;
  snippet: string;
  foundIn: FoundIn;
  /** The channel's handle and the post's number, to ask the server whether it has already sent this one. */
  handle: string;
  messageId: number;
}

/**
 * With server alerts on, the server sends the notification for a post, so the
 * phone stays quiet — but only for matches in a post's own text, and only for
 * posts the server has really looked at (its last-seen post number for the
 * channel has reached this one). A post the
 * server is behind on, or cannot be asked about, is announced by the phone, so
 * a server that is down never means no alert at all.
 */
async function withoutServerHandled(hits: AlertCandidate[]): Promise<AlertCandidate[]> {
  const { getSetting } = await import('../db/queries');
  if ((await getSetting('telegram_server_push')) !== 'on') return hits;
  try {
    const { isConfigured, getSupabase } = await import('../sync/client');
    if (!isConfigured()) return hits;
    const { data, error } = await getSupabase().from('telegram_watch_channels').select('handle,last_message_id');
    if (error || !data) return hits;
    const seen = new Map<string, number>(
      (data as { handle: string; last_message_id: number }[]).map((r) => [r.handle.toLowerCase(), Number(r.last_message_id) || 0])
    );
    // The server reads a post's own text only (photo text needs an optional key, PDF text it cannot
    // read), so a word the phone found inside a photo or PDF was never the server's to announce.
    return hits.filter((h) => h.foundIn !== 'message' || !((seen.get(h.handle) ?? 0) >= h.messageId));
  } catch {
    return hits;
  }
}

/** A few matches each get their own notification, which opens that post; more than that, one summary that opens the list. */
const SEPARATE_ALERTS = 3;

async function ringAlert(candidates: AlertCandidate[]) {
  if (Platform.OS === 'web' || candidates.length === 0) return;
  const hits = await withoutServerHandled(candidates);
  if (hits.length === 0) return;
  try {
    const { getSetting } = await import('../db/queries');
    if ((await getSetting('telegram_keyword_alerts')) === 'off') return;
    const perms = await Notifications.getPermissionsAsync();
    if (!perms.granted) return;
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
        name: 'Telegram keyword alerts',
        importance: Notifications.AndroidImportance.HIGH,
        enableVibrate: true,
      });
    }
    const batches = hits.length <= SEPARATE_ALERTS ? hits.map((h) => [h]) : [hits];
    for (const batch of batches) {
      const text = alertText(batch);
      if (!text) continue;
      await Notifications.scheduleNotificationAsync({
        content: {
          title: text.title,
          body: text.body,
          data: { kind: KEYWORD_NOTIFICATION, hitId: batch.length === 1 ? batch[0].hitId : null },
        },
        trigger: Platform.OS === 'android' ? { channelId: CHANNEL_ID } : null,
      });
    }
  } catch (err) {
    console.warn('[telegram-keywords] Could not show the alert:', err);
  }
}

/** Every match, newest post first. */
export async function listKeywordHits(limit = 200): Promise<KeywordHit[]> {
  const db = await ready();
  const rows = await db.getAllAsync<{
    id: string;
    keyword: string;
    found_in: FoundIn;
    matched_at: string;
    seen: number;
    message_row_id: string;
    channel_name: string | null;
    channel_id: string;
    message_date: string;
    message_text: string | null;
    media_type: string | null;
    media_path: string | null;
  }>(
    `SELECT h.id, h.keyword, h.found_in, h.matched_at, h.seen, h.message_row_id,
            m.channel_name, m.channel_id, m.message_date, m.message_text, m.media_type, m.media_path
     FROM telegram_keyword_hits h
     JOIN telegram_messages m ON m.id = h.message_row_id AND m.deleted = 0
     ORDER BY m.message_date DESC
     LIMIT ?`,
    [limit]
  );
  return rows.map((r) => ({
    id: r.id,
    keyword: r.keyword,
    foundIn: r.found_in,
    matchedAt: r.matched_at,
    seen: r.seen === 1,
    messageRowId: r.message_row_id,
    channelName: r.channel_name || r.channel_id,
    messageDate: r.message_date,
    messageText: r.message_text ?? '',
    mediaType: r.media_type,
    mediaPath: r.media_path,
  }));
}

export async function unseenKeywordHits(): Promise<number> {
  const db = await ready();
  const row = await db.getFirstAsync<{ n: number }>(
    `SELECT COUNT(*) AS n FROM telegram_keyword_hits h
     JOIN telegram_messages m ON m.id = h.message_row_id AND m.deleted = 0
     WHERE h.seen = 0`
  );
  return row?.n ?? 0;
}

export async function markKeywordHitsSeen(): Promise<void> {
  const db = await ready();
  await db.runAsync('UPDATE telegram_keyword_hits SET seen = 1 WHERE seen = 0');
}

export interface KeywordHitDetail extends KeywordHit {
  channelUsername: string | null;
  messageId: number | null;
  /** Every keyword this same post matched. */
  allKeywords: string[];
}

/** One match with its post in full, for the alert screen; marks it seen. */
export async function getKeywordHit(id: string): Promise<KeywordHitDetail | null> {
  const db = await ready();
  const r = await db.getFirstAsync<{
    id: string;
    keyword: string;
    found_in: FoundIn;
    matched_at: string;
    seen: number;
    message_row_id: string;
    channel_name: string | null;
    channel_id: string;
    message_date: string;
    message_text: string | null;
    media_type: string | null;
    media_path: string | null;
    message_id: number | null;
    channel_username: string | null;
  }>(
    `SELECT h.id, h.keyword, h.found_in, h.matched_at, h.seen, h.message_row_id,
            m.channel_name, m.channel_id, m.message_date, m.message_text, m.media_type, m.media_path, m.message_id,
            c.channel_username
     FROM telegram_keyword_hits h
     JOIN telegram_messages m ON m.id = h.message_row_id
     LEFT JOIN telegram_channels c ON c.id = m.channel_id
     WHERE h.id = ?`,
    [id]
  );
  if (!r) return null;
  const others = await db.getAllAsync<{ keyword: string }>(
    'SELECT keyword FROM telegram_keyword_hits WHERE message_row_id = ? ORDER BY keyword COLLATE NOCASE',
    [r.message_row_id]
  );
  await db.runAsync('UPDATE telegram_keyword_hits SET seen = 1 WHERE message_row_id = ?', [r.message_row_id]);
  return {
    id: r.id,
    keyword: r.keyword,
    foundIn: r.found_in,
    matchedAt: r.matched_at,
    seen: true,
    messageRowId: r.message_row_id,
    channelName: r.channel_name || r.channel_id,
    messageDate: r.message_date,
    messageText: r.message_text ?? '',
    mediaType: r.media_type,
    mediaPath: r.media_path,
    channelUsername: r.channel_username,
    messageId: r.message_id,
    allKeywords: others.map((o) => o.keyword),
  };
}

/**
 * What a server push opens: the post by channel and number. The post may not be
 * on this phone yet, so the channel is synced first (which also matches the
 * keywords), then the match is looked up. Returns the match id, or null.
 */
export async function resolveServerPost(channel: string, messageId: number): Promise<string | null> {
  const db = await ready();
  const handle = channel.replace(/^@/, '').toLowerCase();
  const find = () =>
    db.getFirstAsync<{ id: string }>(
      `SELECT h.id FROM telegram_keyword_hits h
       JOIN telegram_messages m ON m.id = h.message_row_id AND m.deleted = 0
       LEFT JOIN telegram_channels c ON c.id = m.channel_id
       WHERE m.message_id = ?
         AND (LOWER(REPLACE(COALESCE(c.channel_username, ''), '@', '')) = ? OR LOWER(m.channel_id) = ?)
       ORDER BY h.matched_at DESC LIMIT 1`,
      [messageId, handle, handle]
    );
  const already = await find();
  if (already) return already.id;

  const row = await db.getFirstAsync<{ id: string }>(
    "SELECT id FROM telegram_channels WHERE LOWER(REPLACE(channel_username, '@', '')) = ?",
    [handle]
  );
  if (row) {
    const { getSetting } = await import('../db/queries');
    const { syncTelegramChannel } = await import('./telegram');
    await syncTelegramChannel((await getSetting('telegram_bot_token')) || '', row.id).catch(() => 0);
  }
  return (await find())?.id ?? null;
}
