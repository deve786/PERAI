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
  const clean = searchableText(text)
    .replace(/\[(Photo|Video|Document):\s*\]/g, ' ')
    .replace(/\s+/g, ' ')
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
