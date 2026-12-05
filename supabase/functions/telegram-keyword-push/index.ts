/**
 * Telegram keyword push — runs on Supabase, once a minute.
 *
 * Reads the public Telegram channels you watch, looks for new posts that
 * contain one of your keywords, and sends a push notification to your phone
 * straight away, even when the app is closed.
 *
 * One file with no imports, so it can be pasted into the Supabase dashboard
 * (Edge Functions → Deploy a new function → Via Editor) as it is.
 *
 * Secrets it reads (Edge Functions → Secrets):
 *   CRON_SECRET     a long random text; the schedule sends it so nobody else can run this
 *   GEMINI_API_KEY  optional; lets it read text inside photos
 *   GEMINI_MODEL    optional; defaults to gemini-2.5-flash-lite
 * SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase itself.
 */

declare const Deno: any;

// ---------------------------------------------------------------- reading a channel page

export interface Post {
  id: number;
  /** ISO time the post was made. */
  date: string;
  text: string;
  photos: string[];
  /** File name of an attached document, if any. */
  docTitle: string | null;
}

const decode = (s: string) =>
  s
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => String.fromCodePoint(Number(n)))
    .trim();

/** The posts on a t.me/s/<channel> page, as the public preview shows them. */
export function parsePosts(html: string): Post[] {
  const posts: Post[] = [];
  const blocks = html.split('<div class="tgme_widget_message_wrap');
  for (let i = 1; i < blocks.length; i++) {
    const b = blocks[i];
    const path = b.match(/data-post="([^"]*)"/)?.[1] ?? '';
    const id = parseInt(path.split('/').pop() || '0', 10);
    if (!id) continue;
    const date = b.match(/<time datetime="([^"]*)"/)?.[1] ?? '';
    const textHtml = b.match(/<div class="tgme_widget_message_text[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? '';
    const photos = [...b.matchAll(/background-image:url\('([^']*)'\)/g)].map((m) => m[1]).filter((u) => !u.includes('/emoji/'));
    const docTitleHtml = b.match(/<div class="[^"]*tgme_widget_message_document_title[^"]*"[^>]*>([\s\S]*?)<\/div>/i)?.[1];
    posts.push({ id, date, text: decode(textHtml), photos, docTitle: docTitleHtml ? decode(docTitleHtml) : null });
  }
  return posts;
}

// ---------------------------------------------------------------- matching

export interface Keyword {
  keyword: string;
  starts_at: string | null;
  ends_at: string | null;
  created_at: string;
}

/** Web addresses are left out, so a word never matches part of a link. */
export const searchable = (text: string) => text.replace(/https?:\/\/\S+/g, ' ');

export function contains(text: string, keyword: string): boolean {
  const k = keyword.trim().toLowerCase();
  return k.length > 0 && searchable(text).toLowerCase().includes(k);
}

export function inWindow(postDate: string, k: Keyword): boolean {
  const t = Date.parse(postDate);
  if (Number.isNaN(t)) return false;
  if (k.starts_at && t < Date.parse(k.starts_at)) return false;
  if (k.ends_at && t > Date.parse(k.ends_at)) return false;
  return true;
}

/** Only posts made after the keyword was set ring the phone (a few minutes' grace for clocks). */
export function isFresh(postDate: string, k: Keyword): boolean {
  const t = Date.parse(postDate);
  const since = Date.parse(k.created_at);
  return !Number.isNaN(t) && !Number.isNaN(since) && t >= since - 10 * 60 * 1000;
}

/** Keywords a post matches, from its text, attachment name, and any text read from its photos. */
export function matchPost(post: Post, keywords: Keyword[], photoText = ''): { keyword: string; where: 'message' | 'photo' | 'file' }[] {
  const out: { keyword: string; where: 'message' | 'photo' | 'file' }[] = [];
  for (const k of keywords) {
    if (!inWindow(post.date, k) || !isFresh(post.date, k)) continue;
    if (contains(post.text, k.keyword)) out.push({ keyword: k.keyword, where: 'message' });
    else if (post.docTitle && contains(post.docTitle, k.keyword)) out.push({ keyword: k.keyword, where: 'file' });
    else if (photoText && contains(photoText, k.keyword)) out.push({ keyword: k.keyword, where: 'photo' });
  }
  return out;
}

export function snippet(text: string, keyword: string, radius = 70): string {
  const clean = searchable(text).replace(/\s+/g, ' ').trim();
  const at = clean.toLowerCase().indexOf(keyword.trim().toLowerCase());
  if (at < 0) return clean.slice(0, radius * 2);
  const start = Math.max(0, at - radius);
  const end = Math.min(clean.length, at + keyword.length + radius);
  return `${start > 0 ? '…' : ''}${clean.slice(start, end)}${end < clean.length ? '…' : ''}`;
}

const WHERE_LABEL = { message: 'In the message', photo: 'In the photo', file: 'In the attached file name' } as const;

/** One push per post: the post's matches folded together. */
export function buildPush(channel: string, post: Post, hits: { keyword: string; where: 'message' | 'photo' | 'file' }[], photoText = '') {
  const words = [...new Set(hits.map((h) => h.keyword))];
  const first = hits[0];
  const source = first.where === 'photo' ? photoText : first.where === 'file' ? post.docTitle ?? '' : post.text;
  return {
    title: `“${words.join('”, “')}” in ${channel}`,
    body: `${WHERE_LABEL[first.where]}: ${snippet(source, first.keyword)}`,
    // The app opens this post from channel + id.
    data: { kind: 'telegram-keyword', source: 'server', channel, messageId: post.id, keyword: first.keyword },
    channelId: 'telegram-keywords',
    sound: 'default',
    priority: 'high',
  };
}

// ---------------------------------------------------------------- the run

type Row = Record<string, any>;

async function rest(path: string, init: RequestInit = {}): Promise<any> {
  const url = `${Deno.env.get('SUPABASE_URL')}/rest/v1/${path}`;
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const res = await fetch(url, {
    ...init,
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'return=minimal', ...(init.headers ?? {}) },
  });
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status} ${await res.text()}`);
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

async function readPhotoText(url: string): Promise<string> {
  const key = Deno.env.get('GEMINI_API_KEY');
  if (!key) return '';
  try {
    const img = await fetch(url);
    if (!img.ok) return '';
    const bytes = new Uint8Array(await img.arrayBuffer());
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    const model = Deno.env.get('GEMINI_MODEL') || 'gemini-2.5-flash-lite';
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: 'Read out all the text in this image exactly. Reply with the text only.' }, { inline_data: { mime_type: img.headers.get('content-type') || 'image/jpeg', data: btoa(bin) } }] }],
      }),
    });
    if (!res.ok) return '';
    const json = await res.json();
    return json?.candidates?.[0]?.content?.parts?.map((p: Row) => p.text ?? '').join('\n') ?? '';
  } catch {
    return '';
  }
}

/**
 * Send to Expo and read its answer: a push can be refused (a wrong Firebase key, a phone that
 * uninstalled the app), and that must show up instead of vanishing.
 */
export async function deliver(messages: Row[]): Promise<{ sent: number; errors: string[] }> {
  let sent = 0;
  const errors: string[] = [];
  for (let i = 0; i < messages.length; i += 100) {
    const batch = messages.slice(i, i + 100);
    try {
      const res = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(batch),
      });
      const json = await res.json().catch(() => null);
      const tickets: Row[] = Array.isArray(json?.data) ? json.data : [];
      if (!res.ok || tickets.length === 0) {
        errors.push(`Expo ${res.status}: ${JSON.stringify(json)?.slice(0, 200)}`);
        continue;
      }
      for (let j = 0; j < tickets.length; j++) {
        if (tickets[j].status === 'ok') {
          sent += 1;
          continue;
        }
        errors.push(`${tickets[j].details?.error ?? 'error'}: ${String(tickets[j].message ?? '').slice(0, 160)}`);
        // A phone that is no longer registered is dropped, so it is not tried every minute.
        if (tickets[j].details?.error === 'DeviceNotRegistered') {
          await rest(`push_tokens?token=eq.${encodeURIComponent(String(batch[j].to))}`, { method: 'DELETE' }).catch(() => {});
        }
      }
    } catch (err) {
      errors.push(`send failed: ${String(err).slice(0, 160)}`);
    }
  }
  return { sent, errors };
}

/** A test notification to every registered phone, so delivery can be checked without waiting for a post. */
export async function sendTest(): Promise<{ test: true; tokens: number; sent: number; errors: string[] }> {
  const tokens: Row[] = await rest('push_tokens?select=token');
  const messages = tokens.map((t) => ({
    to: t.token,
    title: 'Test from your server',
    body: 'If you can read this, instant Telegram alerts can reach this phone.',
    data: { kind: 'telegram-keyword-test' },
    channelId: 'telegram-keywords',
    sound: 'default',
    priority: 'high',
  }));
  const { sent, errors } = await deliver(messages);
  return { test: true, tokens: tokens.length, sent, errors: errors.slice(0, 3) };
}

export interface RunResult {
  channels: number;
  /** Posts that matched a keyword. */
  pushes: number;
  /** Notifications Expo accepted for delivery. */
  sent: number;
  /** Why Expo refused any (first few), e.g. a phone no longer registered. */
  errors: string[];
}

export async function run(): Promise<RunResult> {
  const watches: Row[] = await rest('telegram_watch_channels?select=user_id,handle,last_message_id');
  if (!watches.length) return { channels: 0, pushes: 0, sent: 0, errors: [] };

  const handles = [...new Set(watches.map((w) => w.handle as string))];
  const pages = new Map<string, Post[]>();
  await Promise.all(
    handles.map(async (h) => {
      try {
        const res = await fetch(`https://t.me/s/${encodeURIComponent(h)}`, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' } });
        if (res.ok) pages.set(h, parsePosts(await res.text()));
      } catch {
        // Try again next minute.
      }
    })
  );

  const userIds = [...new Set(watches.map((w) => w.user_id as string))];
  const keywordsByUser = new Map<string, Keyword[]>();
  const tokensByUser = new Map<string, string[]>();
  for (const uid of userIds) {
    keywordsByUser.set(uid, await rest(`telegram_watch_keywords?user_id=eq.${uid}&select=keyword,starts_at,ends_at,created_at`));
    const toks: Row[] = await rest(`push_tokens?user_id=eq.${uid}&select=token`);
    tokensByUser.set(uid, toks.map((t) => t.token as string));
  }

  const messages: Row[] = [];
  const photoCache = new Map<string, string>();
  let pushes = 0;

  for (const w of watches) {
    const posts = pages.get(w.handle);
    if (!posts || posts.length === 0) continue;
    const last = Number(w.last_message_id) || 0;
    const newest = Math.max(...posts.map((p) => p.id));
    const keywords = keywordsByUser.get(w.user_id) ?? [];
    const tokens = tokensByUser.get(w.user_id) ?? [];

    // The first look at a channel only notes where it is up to: no alerts for old posts.
    const fresh = last === 0 ? [] : posts.filter((p) => p.id > last).sort((a, b) => a.id - b.id);

    for (const post of fresh) {
      let hits = matchPost(post, keywords);
      let photoText = '';
      if (hits.length < keywords.length && post.photos.length > 0 && Deno.env.get('GEMINI_API_KEY')) {
        const key = `${w.handle}/${post.id}`;
        if (!photoCache.has(key)) photoCache.set(key, await readPhotoText(post.photos[0]));
        photoText = photoCache.get(key) ?? '';
        if (photoText) hits = matchPost(post, keywords, photoText);
      }
      if (hits.length === 0 || tokens.length === 0) continue;
      for (const t of tokens) messages.push({ to: t, ...buildPush(w.handle, post, hits, photoText) });
      pushes += 1;
    }

    if (newest > last) {
      await rest(`telegram_watch_channels?user_id=eq.${w.user_id}&handle=eq.${encodeURIComponent(w.handle)}`, {
        method: 'PATCH',
        body: JSON.stringify({ last_message_id: newest }),
      });
    }
  }

  const { sent, errors } = await deliver(messages);
  if (pushes > 0 || errors.length > 0) console.log(JSON.stringify({ pushes, sent, errors: errors.slice(0, 3) }));
  return { channels: handles.length, pushes, sent, errors: errors.slice(0, 3) };
}

if (typeof Deno !== 'undefined' && Deno.serve) {
  Deno.serve(async (req: Request) => {
    const secret = Deno.env.get('CRON_SECRET');
    if (!secret || req.headers.get('x-cron-secret') !== secret) {
      return new Response('Not allowed', { status: 401 });
    }
    try {
      // {"test": true} in the request body sends a test notification instead of checking channels.
      const body = await req.json().catch(() => ({}));
      const result = body?.test === true ? await sendTest() : await run();
      return new Response(JSON.stringify(result), { headers: { 'Content-Type': 'application/json' } });
    } catch (err) {
      console.error(err);
      return new Response(String(err), { status: 500 });
    }
  });
}
