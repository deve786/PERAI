/** Marker characters FTS5's snippet() wraps around matches (never appear in normal text). */
export const HIT_START = '\u0001';
export const HIT_END = '\u0002';

/**
 * Turns what the user typed into a safe FTS5 MATCH expression: every word becomes a quoted
 * prefix term, all terms must match. Returns null when nothing searchable was typed.
 *
 *   "ottap fever"  ->  "ottap"* "fever"*
 *   "KH-77102"     ->  "KH-77102"*   (tokenised as the phrase kh 77102)
 */
export function buildFtsQuery(input: string): string | null {
  const terms = input
    .split(/\s+/)
    .map((t) => t.replace(/["*^(){}[\]:]/g, '').trim())
    .filter((t) => /[\p{L}\p{N}]/u.test(t));
  if (terms.length === 0) return null;
  return terms.map((t) => `"${t}"*`).join(' ');
}

export interface SnippetPart {
  text: string;
  hit: boolean;
}

/** Splits an FTS snippet into plain / highlighted parts for rendering. */
export function splitHighlights(snippet: string): SnippetPart[] {
  const parts: SnippetPart[] = [];
  let rest = snippet;
  while (rest.length > 0) {
    const s = rest.indexOf(HIT_START);
    if (s === -1) {
      parts.push({ text: rest, hit: false });
      break;
    }
    if (s > 0) parts.push({ text: rest.slice(0, s), hit: false });
    const e = rest.indexOf(HIT_END, s);
    const end = e === -1 ? rest.length : e;
    parts.push({ text: rest.slice(s + 1, end), hit: true });
    rest = e === -1 ? '' : rest.slice(e + 1);
  }
  return parts.filter((p) => p.text.length > 0);
}
