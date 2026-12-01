/**
 * Keyword alerts for Telegram: the pure part, so it can be tested under Node.
 *
 * A message matches a keyword when the keyword appears anywhere in what was
 * saved for it — the post's own text, the text read out of its photo, or the
 * text pulled out of its PDF — ignoring case. Links are left out first, so a
 * keyword never matches part of a file's web address.
 */

export type FoundIn = 'message' | 'photo' | 'pdf';

const MAX_KEYWORD = 40;

/** "  Cochin   Port " → "Cochin Port". Empty when nothing usable is left. */
export function normalizeKeyword(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, MAX_KEYWORD);
}

/** Several at once: "ship, cargo; Kochi" → ["ship", "cargo", "Kochi"], without repeats (any case). */
export function parseKeywords(raw: string): string[] {
  const out: string[] = [];
  for (const part of raw.split(/[,;\n]/)) {
    const k = normalizeKeyword(part);
    if (k && !out.some((o) => o.toLowerCase() === k.toLowerCase())) out.push(k);
  }
  return out;
}

/** The saved text with web addresses taken out (photo links carry the bot token and random words). */
export function searchableText(text: string | null | undefined): string {
  return (text ?? '').replace(/https?:\/\/\S+/g, ' ');
}

export function matchesKeyword(text: string | null | undefined, keyword: string): boolean {
  const k = keyword.trim().toLowerCase();
  return k.length > 0 && searchableText(text).toLowerCase().includes(k);
}

// The labels the Telegram import writes in front of text it read from a photo or a document.
const PHOTO_MARKS = ['[extracted poster/photo text]', '[extracted poster/image text]', '[image ocr content]'];
const PDF_MARKS = ['[extracted document', '[attached cargo/document', '[attached document', '[document:'];

/** Where in the message the keyword was found: its text, its photo, or its PDF. */
export function whereFound(text: string | null | undefined, keyword: string): FoundIn {
  const lower = searchableText(text).toLowerCase();
  const at = lower.indexOf(keyword.trim().toLowerCase());
  if (at < 0) return 'message';
  let best: { at: number; kind: FoundIn } = { at: -1, kind: 'message' };
  for (const mark of PHOTO_MARKS) {
    const m = lower.lastIndexOf(mark, at);
    if (m > best.at) best = { at: m, kind: 'photo' };
  }
  for (const mark of PDF_MARKS) {
    const m = lower.lastIndexOf(mark, at);
    if (m > best.at) best = { at: m, kind: 'pdf' };
  }
  return best.kind;
}

/** A short piece of the text around the keyword, for a list or a notification. */
export function snippetAround(text: string | null | undefined, keyword: string, radius = 60): string {
  // The import's own labels ("[Extracted Poster/Image Text]:") are not part of the post.
  const clean = searchableText(text)
    .replace(/\[[^\]\n]*\]:?/g, ' · ')
    .replace(/\s+/g, ' ')
    .replace(/(\s·\s*)+/g, ' · ')
    .replace(/^\s*·\s*|\s*·\s*$/g, '')
    .trim();
  const at = clean.toLowerCase().indexOf(keyword.trim().toLowerCase());
  if (at < 0) return clean.slice(0, radius * 2);
  const start = Math.max(0, at - radius);
  const end = Math.min(clean.length, at + keyword.length + radius);
  return `${start > 0 ? '…' : ''}${clean.slice(start, end)}${end < clean.length ? '…' : ''}`;
}

/**
 * Whether a match should ring the phone: only for posts made after the
 * keyword was set (with a few minutes' grace for clocks), so adding a keyword
 * or a channel does not set off an alert for every old post.
 */
export function isFreshMatch(messageDate: string, keywordCreatedAt: string): boolean {
  const posted = Date.parse(messageDate);
  const since = Date.parse(keywordCreatedAt);
  if (Number.isNaN(posted) || Number.isNaN(since)) return false;
  return posted >= since - 10 * 60 * 1000;
}

export const FOUND_IN_LABEL: Record<FoundIn, string> = {
  message: 'In the message',
  photo: 'In the photo',
  pdf: 'In the PDF',
};

/** One notification for a batch of matches: the match itself, or a count. */
export function alertText(
  hits: { keyword: string; channel: string; snippet: string; foundIn: FoundIn }[]
): { title: string; body: string } | null {
  if (hits.length === 0) return null;
  if (hits.length === 1) {
    const h = hits[0];
    return { title: `“${h.keyword}” in ${h.channel}`, body: `${FOUND_IN_LABEL[h.foundIn]}: ${h.snippet}` };
  }
  const words = [...new Set(hits.map((h) => h.keyword))];
  const named = words.length <= 3 ? words.map((w) => `“${w}”`).join(', ') : `${words.length} keywords`;
  return { title: `${hits.length} Telegram posts match ${named}`, body: hits[0].snippet };
}

/**
 * Each keyword is watched over a window: from a moment on with no end
 * ("from now on"), or between two dates. Null start means no lower limit
 * (keywords made before windows existed); null end means it never stops.
 */
export interface KeywordWindow {
  startsAt: string | null;
  endsAt: string | null;
}

/** Whether a post falls inside the keyword's window. */
export function inWindow(messageDate: string, w: KeywordWindow): boolean {
  const t = Date.parse(messageDate);
  if (Number.isNaN(t)) return false;
  if (w.startsAt && t < Date.parse(w.startsAt)) return false;
  if (w.endsAt && t > Date.parse(w.endsAt)) return false;
  return true;
}

export type WindowStatus = 'upcoming' | 'active' | 'ended';

export function windowStatus(w: KeywordWindow, now: Date): WindowStatus {
  const t = now.getTime();
  if (w.startsAt && t < Date.parse(w.startsAt)) return 'upcoming';
  if (w.endsAt && t > Date.parse(w.endsAt)) return 'ended';
  return 'active';
}

/** The start of a day (local) and the very end of another, as stored for a date range. */
export function dayStart(day: Date): string {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, 0, 0, 0).toISOString();
}
export function dayEnd(day: Date): string {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), 23, 59, 59, 999).toISOString();
}

/**
 * Whether a new match should ring the phone: the post is inside the window,
 * and was made after the keyword was set (old posts found when adding a
 * keyword are listed quietly).
 */
export function shouldAlert(messageDate: string, keywordCreatedAt: string, w: KeywordWindow): boolean {
  return inWindow(messageDate, w) && isFreshMatch(messageDate, keywordCreatedAt);
}

export interface PostSection {
  kind: FoundIn;
  title: string;
  text: string;
}

export interface PostParts {
  sections: PostSection[];
  /** Images to show: photo links saved with the post. */
  photos: string[];
  /** Names of attached documents. */
  documents: string[];
  /** Other links: a document's page, a video. */
  links: string[];
}

const URL_LINE = /^https?:\/\/\S+$/;

/**
 * Split a saved post into what it is made of: the message itself, the text
 * read from its photo, the text pulled out of its PDF — plus the photos,
 * documents and links attached. The import writes each part under a label
 * in square brackets; this reads those labels back.
 */
export function splitPost(raw: string | null | undefined): PostParts {
  const parts: PostParts = { sections: [], photos: [], documents: [], links: [] };
  let current: PostSection = { kind: 'message', title: 'Message', text: '' };
  let inPhotoList = false;
  const flush = () => {
    const text = current.text.replace(/\n{3,}/g, '\n\n').trim();
    if (text) parts.sections.push({ ...current, text });
  };

  for (const line of (raw ?? '').split('\n')) {
    const head = line.trim().match(/^\[([^\]:]+?)(?::\s*([^\]]*))?\]:?\s*(.*)$/);
    if (head) {
      const label = head[1].trim().toLowerCase();
      const value = (head[2] ?? '').trim();
      const rest = head[3].trim();
      inPhotoList = false;
      if (label === 'photo') {
        if (/^https?:/.test(value)) parts.photos.push(value);
        continue;
      }
      if (label === 'video' || label === 'document link') {
        if (/^https?:/.test(value)) parts.links.push(value);
        continue;
      }
      if (label === 'document') {
        if (value) parts.documents.push(value);
        continue;
      }
      if (label.startsWith('attached photos')) {
        inPhotoList = true;
        continue;
      }
      if (label.includes('poster') || label.includes('image ocr') || label.includes('photo text')) {
        flush();
        current = { kind: 'photo', title: 'Text in the photo', text: rest };
        continue;
      }
      if (label.includes('document')) {
        flush();
        if (value && !parts.documents.includes(value)) parts.documents.push(value);
        current = { kind: 'pdf', title: value ? `Text in ${value}` : 'Text in the document', text: rest };
        continue;
      }
    }
    const t = line.trim();
    if (URL_LINE.test(t)) {
      (inPhotoList ? parts.photos : parts.links).push(t);
      continue;
    }
    current.text += `${line}\n`;
  }
  flush();
  return parts;
}

/** The text cut into plain runs and runs that are the keyword, for showing it highlighted. */
export function highlightParts(text: string, keyword: string): { text: string; hit: boolean }[] {
  const k = keyword.trim();
  if (!k) return [{ text, hit: false }];
  const lower = text.toLowerCase();
  const needle = k.toLowerCase();
  const out: { text: string; hit: boolean }[] = [];
  let i = 0;
  for (;;) {
    const at = lower.indexOf(needle, i);
    if (at < 0) break;
    if (at > i) out.push({ text: text.slice(i, at), hit: false });
    out.push({ text: text.slice(at, at + k.length), hit: true });
    i = at + k.length;
  }
  if (i < text.length) out.push({ text: text.slice(i), hit: false });
  return out;
}

/** A link to the post in Telegram, for a public channel. */
export function postLink(channelUsername: string | null | undefined, messageId: number | null | undefined): string | null {
  const handle = (channelUsername ?? '').replace(/^@/, '').replace(/^(?:https?:\/\/)?t\.me\/(?:s\/)?/, '').trim();
  if (!handle || !messageId || /[^A-Za-z0-9_]/.test(handle)) return null;
  return `https://t.me/${handle}/${messageId}`;
}

/** Matches of the same post folded into one, keeping every keyword it matched; newest post first as given. */
export function groupByPost<T extends { messageRowId: string; keyword: string }>(hits: T[]): (T & { keywords: string[] })[] {
  const out: (T & { keywords: string[] })[] = [];
  const at = new Map<string, number>();
  for (const h of hits) {
    const i = at.get(h.messageRowId);
    if (i === undefined) {
      at.set(h.messageRowId, out.length);
      out.push({ ...h, keywords: [h.keyword] });
    } else if (!out[i].keywords.some((k) => k.toLowerCase() === h.keyword.toLowerCase())) {
      out[i].keywords.push(h.keyword);
    }
  }
  return out;
}
