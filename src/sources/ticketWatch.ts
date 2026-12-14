/**
 * Ticket-release reminders: "tell me when tickets for MV Corals on 20 Dec (Kochi, Kavaratti) are released".
 * A watch is checked against every new Telegram post (and text read from a photo or PDF), and against
 * what is new on the websites you track. A match is listed on the Ticket reminders screen and sent
 * as a notification. The matching rules are in ticketLogic.ts.
 */
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { getSourcesDb, uuid } from './client';
import { changedPassages, matchTicketRelease, ticketWatchStatus, type TicketWatchSpec } from './ticketLogic';

/** Notification data for a ticket alert; tapping one opens the Ticket reminders screen. */
export const TICKET_NOTIFICATION = 'ticket-release';
const CHANNEL_ID = 'ticket-alerts';

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS ticket_watches (
    id TEXT PRIMARY KEY NOT NULL,
    ship_key TEXT,
    ship_name TEXT,
    travel_date TEXT,
    places TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE IF NOT EXISTS ticket_hits (
    id TEXT PRIMARY KEY NOT NULL,
    watch_id TEXT NOT NULL,
    source TEXT NOT NULL,
    source_ref TEXT NOT NULL,
    title TEXT NOT NULL,
    snippet TEXT NOT NULL,
    body TEXT NOT NULL,
    date_stated INTEGER NOT NULL DEFAULT 1,
    posted_at TEXT NOT NULL,
    found_at TEXT NOT NULL,
    seen INTEGER NOT NULL DEFAULT 0,
    UNIQUE(watch_id, source, source_ref)
  );
  CREATE INDEX IF NOT EXISTS idx_ticket_hits_posted ON ticket_hits (posted_at);
  CREATE TABLE IF NOT EXISTS ticket_site_state (
    page_url TEXT PRIMARY KEY NOT NULL,
    site_id TEXT NOT NULL,
    text TEXT NOT NULL,
    checked_at TEXT NOT NULL
  );
`;

let ready: Promise<void> | null = null;
async function db() {
  const d = await getSourcesDb();
  if (!ready) {
    ready = d.execAsync(SCHEMA).catch((e) => {
      ready = null;
      throw e;
    });
  }
  await ready;
  return d;
}

export interface TicketWatch extends TicketWatchSpec {
  id: string;
  shipName: string | null;
  createdAt: string;
  enabled: boolean;
}

interface WatchRow {
  id: string;
  ship_key: string | null;
  ship_name: string | null;
  travel_date: string | null;
  places: string;
  created_at: string;
  enabled: number;
}

const toWatch = (r: WatchRow): TicketWatch => ({
  id: r.id,
  shipKey: r.ship_key,
  shipName: r.ship_name,
  travelDate: r.travel_date,
  places: safePlaces(r.places),
  createdAt: r.created_at,
  enabled: r.enabled === 1,
});

function safePlaces(json: string): string[] {
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? v.filter((p) => typeof p === 'string') : [];
  } catch {
    return [];
  }
}

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export async function listTicketWatches(): Promise<TicketWatch[]> {
  const d = await db();
  const rows = await d.getAllAsync<WatchRow>('SELECT * FROM ticket_watches ORDER BY created_at DESC');
  return rows.map(toWatch);
}

export async function addTicketWatch(input: { shipKey: string | null; shipName: string | null; travelDate: string | null; places: string[] }): Promise<TicketWatch> {
  const d = await db();
  const id = uuid();
  const createdAt = new Date().toISOString();
  await d.runAsync(
    'INSERT INTO ticket_watches (id, ship_key, ship_name, travel_date, places, created_at, enabled) VALUES (?, ?, ?, ?, ?, ?, 1)',
    [id, input.shipKey, input.shipName, input.travelDate, JSON.stringify(input.places), createdAt]
  );
  // Recent posts that already say it show up straight away, without an alert.
  await scanTicketWatches({ notify: false }).catch(() => undefined);
  return { id, ...input, createdAt, enabled: true };
}

export async function setTicketWatchEnabled(id: string, enabled: boolean): Promise<void> {
  const d = await db();
  await d.runAsync('UPDATE ticket_watches SET enabled = ? WHERE id = ?', [enabled ? 1 : 0, id]);
}

export async function removeTicketWatch(id: string): Promise<void> {
  const d = await db();
  await d.runAsync('DELETE FROM ticket_hits WHERE watch_id = ?', [id]);
  await d.runAsync('DELETE FROM ticket_watches WHERE id = ?', [id]);
}

/** Watches that are on and whose day has not passed. */
async function activeWatches(): Promise<TicketWatch[]> {
  const t = today();
  return (await listTicketWatches()).filter((w) => w.enabled && ticketWatchStatus(w, t) === 'watching');
}

// ---------------------------------------------------------------- finding matches

interface Candidate {
  hitId: string;
  watchId: string;
  title: string;
  snippet: string;
  source: 'telegram' | 'website';
  shipName: string | null;
  dateStated: boolean;
}

/** Strips the markers sync adds around photo and document text, keeping the text itself. */
function readable(text: string): string {
  return text
    .replace(/\[(?:Extracted Poster\/Image Text|Extracted Document[^\]]*)\]:?/gi, '\n')
    .replace(/\[(?:Photo|Document)[^\]]*\]/gi, ' ');
}

/** How far back posts are looked at when a watch is made: recent enough to matter. */
const LOOKBACK_DAYS = 21;

/**
 * Looks through saved Telegram posts for ticket releases the watches have not been matched with yet.
 * Run after every sync and after a photo or PDF is read (a poster often carries the notice).
 */
export async function scanTicketWatches(opts: { notify: boolean } = { notify: true }): Promise<number> {
  const watches = await activeWatches();
  if (watches.length === 0) return 0;
  const d = await db();
  const since = new Date(Date.now() - LOOKBACK_DAYS * 864e5).toISOString();
  const rows = await d.getAllAsync<{ id: string; message_text: string; message_date: string; channel_name: string | null }>(
    `SELECT id, message_text, message_date, channel_name
       FROM telegram_messages
      WHERE deleted = 0 AND message_date >= ? AND message_text IS NOT NULL
        AND (lower(message_text) LIKE '%ticket%' OR lower(message_text) LIKE '%tkt%'
             OR lower(message_text) LIKE '%booking%' OR lower(message_text) LIKE '%reservation%')
      ORDER BY message_date DESC LIMIT 400`,
    [since]
  );
  const now = new Date().toISOString();
  const fresh: Candidate[] = [];
  let found = 0;
  for (const w of watches) {
    const done = new Set(
      (await d.getAllAsync<{ source_ref: string }>("SELECT source_ref FROM ticket_hits WHERE watch_id = ? AND source = 'telegram'", [w.id])).map((r) => r.source_ref)
    );
    for (const row of rows) {
      if (done.has(row.id)) continue;
      const posted = new Date(row.message_date);
      // Posts from before the watch was made are listed quietly.
      const wasBefore = row.message_date < w.createdAt;
      const m = matchTicketRelease(readable(row.message_text), w, posted);
      if (!m) continue;
      const hitId = uuid();
      const res = await d.runAsync(
        `INSERT OR IGNORE INTO ticket_hits (id, watch_id, source, source_ref, title, snippet, body, date_stated, posted_at, found_at, seen)
         VALUES (?, ?, 'telegram', ?, ?, ?, ?, ?, ?, ?, ?)`,
        [hitId, w.id, row.id, row.channel_name || 'Telegram', m.snippet, readable(row.message_text).trim().slice(0, 3000), m.dateStated ? 1 : 0, row.message_date, now, opts.notify && !wasBefore ? 0 : 1]
      );
      if (res.changes === 0) continue;
      found += 1;
      if (opts.notify && !wasBefore) {
        fresh.push({ hitId, watchId: w.id, title: row.channel_name || 'Telegram', snippet: m.snippet, source: 'telegram', shipName: w.shipName, dateStated: m.dateStated });
      }
    }
  }
  if (fresh.length > 0) await ringAlert(fresh);
  return found;
}

const hashOf = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
};

/** A tracked website was read again: check what is new on it. Not called for the first read, which is only a baseline. */
export async function scanWebsiteChange(site: { id: string; url: string; title: string | null }, oldContent: string, newContent: string): Promise<number> {
  const watches = await activeWatches();
  if (watches.length === 0) return 0;
  const passages = changedPassages(oldContent, newContent);
  if (passages.length === 0) return 0;
  const d = await db();
  const now = new Date();
  const fresh: Candidate[] = [];
  let found = 0;
  for (const w of watches) {
    for (const passage of passages) {
      const m = matchTicketRelease(passage, w, now);
      if (!m) continue;
      const hitId = uuid();
      const res = await d.runAsync(
        `INSERT OR IGNORE INTO ticket_hits (id, watch_id, source, source_ref, title, snippet, body, date_stated, posted_at, found_at, seen)
         VALUES (?, ?, 'website', ?, ?, ?, ?, ?, ?, ?, 0)`,
        [hitId, w.id, `${site.id}:${hashOf(m.snippet)}`, site.title || site.url, m.snippet, passage.slice(0, 3000), m.dateStated ? 1 : 0, now.toISOString(), now.toISOString()]
      );
      if (res.changes === 0) continue;
      found += 1;
      fresh.push({ hitId, watchId: w.id, title: site.title || site.url, snippet: m.snippet, source: 'website', shipName: w.shipName, dateStated: m.dateStated });
    }
  }
  if (fresh.length > 0) await ringAlert(fresh);
  return found;
}

// ---------------------------------------------------------------- websites, while tickets are awaited

/** Are there reminders that are on and still worth watching? (Decides whether background checks run.) */
export async function hasActiveTicketWatches(): Promise<boolean> {
  try {
    return (await activeWatches()).length > 0;
  } catch {
    return false;
  }
}

/** How often tracked websites are looked at while a reminder is on. Android runs background work every 15 minutes at best. */
export const WEBSITE_CHECK_MINUTES = 15;
const LAST_CHECK_KEY = 'ticket_web_checked_at';
const PAGES_PER_SITE = 5;
const MAX_PAGES = 12;
const MAX_STORED_CHARS = 150_000;

async function fetchText(url: string, timeoutMs: number): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
      },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const type = (res.headers.get('content-type') || '').toLowerCase();
    const raw = await res.text();
    if (!raw || raw.length > 5 * 1024 * 1024) return null;
    if (type.includes('json')) {
      // A notice served as data: every text value on a line of its own.
      const lines: string[] = [];
      const walk = (v: unknown) => {
        if (typeof v === 'string') lines.push(v);
        else if (Array.isArray(v)) v.forEach(walk);
        else if (v && typeof v === 'object') Object.values(v as Record<string, unknown>).forEach(walk);
      };
      try {
        walk(JSON.parse(raw));
      } catch {
        return null;
      }
      return lines.join('\n').slice(0, MAX_STORED_CHARS);
    }
    if (type && !type.includes('html') && !type.includes('text/plain')) return null;
    const { extractTextFromHtml } = await import('./websiteLogic');
    return extractTextFromHtml(raw).slice(0, MAX_STORED_CHARS);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** The pages worth looking at on a site: its address, then pages that talk about tickets or notices. */
async function pagesToWatch(site: { url: string; content: string }): Promise<string[]> {
  const { extractScrapedPages } = await import('./websiteLogic');
  const known = extractScrapedPages(site.content, site.url);
  const relevant = /ticket|booking|notice|announce|alert|schedule|sailing|voyage|passenger/i;
  const ranked = [...known].sort((a, b) => Number(relevant.test(b.content)) - Number(relevant.test(a.content)) || a.pageNumber - b.pageNumber);
  return [...new Set([site.url, ...ranked.map((p) => p.url)])].slice(0, PAGES_PER_SITE);
}

let checkingSites = false;

/**
 * Looks at the tracked websites' pages again and reports a ticket release among what changed since the
 * last look. The first look at a page is only a baseline. Safe to call often: it does nothing until
 * 15 minutes have passed (or `force`), and only when a reminder is on. `budgetMs` limits the time,
 * for the background where there is little.
 */
export async function checkTicketWebsites(opts: { force?: boolean; budgetMs?: number } = {}): Promise<number> {
  if (checkingSites) return 0;
  checkingSites = true;
  try {
    if (!(await hasActiveTicketWatches())) return 0;
    const { getSetting, setSetting } = await import('../db/queries');
    if (!opts.force) {
      const last = Date.parse((await getSetting(LAST_CHECK_KEY)) || '');
      // A little under 15 minutes, so a background run that comes slightly early is not skipped.
      if (Number.isFinite(last) && Date.now() - last < (WEBSITE_CHECK_MINUTES - 1) * 60_000) return 0;
    }
    await setSetting(LAST_CHECK_KEY, new Date().toISOString());

    const started = Date.now();
    const budget = opts.budgetMs ?? 60_000;
    const d = await db();
    const sites = await d.getAllAsync<{ id: string; url: string; title: string | null; content: string }>(
      'SELECT id, url, title, content FROM website_data WHERE deleted = 0'
    );
    const jobs: { site: (typeof sites)[number]; pageUrl: string }[] = [];
    for (const site of sites) {
      for (const pageUrl of await pagesToWatch(site)) jobs.push({ site, pageUrl });
    }

    let found = 0;
    let next = 0;
    const worker = async () => {
      while (next < jobs.length && next < MAX_PAGES && Date.now() - started < budget) {
        const job = jobs[next++];
        const text = await fetchText(job.pageUrl, 10_000);
        if (text === null) continue;
        const before = await d.getFirstAsync<{ text: string }>('SELECT text FROM ticket_site_state WHERE page_url = ?', [job.pageUrl]);
        await d.runAsync(
          'INSERT OR REPLACE INTO ticket_site_state (page_url, site_id, text, checked_at) VALUES (?, ?, ?, ?)',
          [job.pageUrl, job.site.id, text, new Date().toISOString()]
        );
        if (before) found += await scanWebsiteChange({ id: job.site.id, url: job.pageUrl, title: job.site.title }, before.text, text);
      }
    };
    // A few pages at a time, so a slow site does not use up the time.
    await Promise.all([worker(), worker(), worker()]);
    // Pages of sites that are no longer tracked are forgotten.
    await d.runAsync('DELETE FROM ticket_site_state WHERE site_id NOT IN (SELECT id FROM website_data WHERE deleted = 0)');
    return found;
  } catch (err) {
    console.warn('[ticket-watch] Website check failed:', err);
    return 0;
  } finally {
    checkingSites = false;
  }
}

// ---------------------------------------------------------------- the notification

/** A few matches each get their own notification; more than that, one summary. */
const SEPARATE_ALERTS = 3;

async function ringAlert(hits: Candidate[]) {
  if (Platform.OS === 'web' || hits.length === 0) return;
  try {
    const perms = await Notifications.getPermissionsAsync();
    if (!perms.granted) return;
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
        name: 'Ticket release alerts',
        importance: Notifications.AndroidImportance.HIGH,
        enableVibrate: true,
      });
    }
    const batches = hits.length <= SEPARATE_ALERTS ? hits.map((h) => [h]) : [hits];
    for (const batch of batches) {
      const one = batch.length === 1 ? batch[0] : null;
      const title = one ? `Tickets released${one.shipName ? ` · ${one.shipName}` : ''}` : `${batch.length} ticket release notices`;
      const body = one
        ? `${one.snippet}${one.dateStated ? '' : ' (no date given)'}\n${one.source === 'telegram' ? 'Telegram' : 'Website'} · ${one.title}`
        : batch.map((h) => h.snippet).join('\n').slice(0, 300);
      await Notifications.scheduleNotificationAsync({
        content: { title, body, data: { kind: TICKET_NOTIFICATION, hitId: one ? one.hitId : null } },
        trigger: Platform.OS === 'android' ? { channelId: CHANNEL_ID } : null,
      });
    }
  } catch (err) {
    console.warn('[ticket-watch] Could not show the alert:', err);
  }
}

// ---------------------------------------------------------------- what the screen shows

export interface TicketHit {
  id: string;
  watchId: string;
  source: 'telegram' | 'website';
  title: string;
  snippet: string;
  body: string;
  dateStated: boolean;
  postedAt: string;
  seen: boolean;
}

export async function listTicketHits(limit = 100): Promise<TicketHit[]> {
  const d = await db();
  const rows = await d.getAllAsync<{ id: string; watch_id: string; source: 'telegram' | 'website'; title: string; snippet: string; body: string; date_stated: number; posted_at: string; seen: number }>(
    'SELECT id, watch_id, source, title, snippet, body, date_stated, posted_at, seen FROM ticket_hits ORDER BY posted_at DESC LIMIT ?',
    [limit]
  );
  return rows.map((r) => ({ id: r.id, watchId: r.watch_id, source: r.source, title: r.title, snippet: r.snippet, body: r.body, dateStated: r.date_stated === 1, postedAt: r.posted_at, seen: r.seen === 1 }));
}

export async function markTicketHitsSeen(): Promise<void> {
  const d = await db();
  await d.runAsync('UPDATE ticket_hits SET seen = 1 WHERE seen = 0');
}
