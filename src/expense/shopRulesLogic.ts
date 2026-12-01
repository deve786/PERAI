/**
 * Shop rules: "when the note contains X, the shop is Y". The pure part — which
 * rule applies to a note — so it can be tested; storage is in shopRules.ts.
 */
export interface ShopRule {
  id: string;
  match_text: string;
  shop: string;
  created_at: string;
}

const norm = (s: string | null | undefined) => (s ?? '').trim().toLowerCase();

/**
 * The rule that applies to an expense's note (title) and longer notes, or
 * null. Matching is "contains", ignoring case. When several rules match, the
 * one with the longest text wins, since it is the most specific.
 */
export function matchShopRule<T extends { match_text: string; shop: string }>(
  rules: T[],
  note: string | null | undefined,
  notes?: string | null
): T | null {
  const hay = `${norm(note)}\n${norm(notes)}`;
  let best: T | null = null;
  for (const r of rules) {
    const text = norm(r.match_text);
    if (!text || !r.shop.trim() || !hay.includes(text)) continue;
    if (!best || text.length > norm(best.match_text).length) best = r;
  }
  return best;
}

/**
 * The shop to save with an expense: the one already set, else the rule's.
 * A rule never replaces a shop that is there.
 */
export function shopFor<T extends { match_text: string; shop: string }>(
  current: string | null | undefined,
  rules: T[],
  note: string | null | undefined,
  notes?: string | null
): string {
  const set = (current ?? '').trim();
  if (set) return set;
  return matchShopRule(rules, note, notes)?.shop.trim() ?? '';
}

/** The text a rule can be made from, offered once a shop is picked: the title, trimmed. */
export function suggestRuleText(note: string | null | undefined): string {
  return (note ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
}
