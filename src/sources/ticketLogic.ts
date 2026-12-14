/**
 * Ticket-release reminders — the pure part. Decides whether a piece of text (a Telegram post, or a
 * passage that is new on a website) announces that tickets are being released, and whether it is
 * for the ship, the date and the places a person is waiting for. No database, no network: tested
 * under Node in scripts/test-logic.ts. The saving and the notifications are in ticketWatch.ts.
 */
import { editDistance, findShipMentions, matchPort, spellingTolerance } from './shipLogic';

export interface TicketWatchSpec {
  /** Key of the ship waited for (see shipKeyOf), or null for any ship. */
  shipKey: string | null;
  /** The day of travel, YYYY-MM-DD, or null for any day. */
  travelDate: string | null;
  /** Places (port names as in PORTS); a post naming any one of them counts. Empty: any place. */
  places: string[];
}

export interface TicketMatch {
  /** The words the alert shows. */
  snippet: string;
  /** False when the text names no date at all, so the day could not be checked. */
  dateStated: boolean;
  /** The places from the watch that the text names. */
  places: string[];
}

// ---------------------------------------------------------------- is it a ticket release?

const TICKET = /\b(?:tickets?|tkts?|booking|bookings|reservation|reservations)\b/i;
const RELEASE =
  /\b(?:releas\w*|open(?:s|ed|ing)?|available|start(?:s|ed|ing)?|issu(?:e|es|ed|ing)|on sale|sale|commenc\w*|resum\w*|live|begin\w*|will be (?:given|sold)|counter)\b/i;
const NOT_RELEASE =
  /\b(?:closed|sold out|houseful|housefull|no tickets?|not (?:yet )?(?:available|open(?:ed)?|started)|cancel\w*|refund\w*)\b/i;

/** Does the text say tickets are being released, opened or put on sale? */
export function isTicketRelease(text: string): boolean {
  if (!TICKET.test(text)) return false;
  // Judge it clause by clause, so "booking closed" in one line does not hide "tickets released" in another.
  return text
    .split(/\n+|(?<=[.!?])\s+/)
    .some((clause) => TICKET.test(clause) && RELEASE.test(clause) && !NOT_RELEASE.test(clause));
}

// ---------------------------------------------------------------- dates

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const monthIndex = (name: string) => MONTHS.indexOf(name.slice(0, 3).toLowerCase());
const pad = (n: number) => String(n).padStart(2, '0');

function validDay(y: number, m0: number, d: number): boolean {
  if (m0 < 0 || m0 > 11 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m0, d));
  return dt.getUTCMonth() === m0 && dt.getUTCDate() === d;
}

/**
 * Days a text names, as YYYY-MM-DD: "20/12", "20.12.2026", "20th Dec", "Dec 20", "18-20 Dec".
 * A day with no year is taken in the year of the post, or the next one when that would be long past.
 */
export function datesIn(text: string, posted: Date): string[] {
  const found = new Set<string>();
  const add = (y: number | null, m0: number, d: number) => {
    let year = y ?? posted.getFullYear();
    if (y !== null && y < 100) year += 2000;
    if (!validDay(year, m0, d)) return;
    if (y === null && Date.UTC(year, m0, d) < posted.getTime() - 60 * 864e5) year += 1;
    if (!validDay(year, m0, d)) return;
    found.add(`${year}-${pad(m0 + 1)}-${pad(d)}`);
  };

  // 18-20 Dec, 18 to 20 December: every day in the range.
  for (const m of text.matchAll(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:-|–|to)\\s*(\\d{1,2})(?:st|nd|rd|th)?\\s+${MONTH}\\b(?:\\s*,?\\s*(\\d{4}))?`, 'gi'))) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const mo = monthIndex(m[3]);
    if (b >= a && b - a <= 31) for (let d = a; d <= b; d++) add(m[4] ? Number(m[4]) : null, mo, d);
  }
  // 20th Dec, 20 December 2026
  for (const m of text.matchAll(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}\\b(?:\\s*,?\\s*(\\d{4}))?`, 'gi'))) {
    add(m[3] ? Number(m[3]) : null, monthIndex(m[2]), Number(m[1]));
  }
  // Dec 20, December 20th
  for (const m of text.matchAll(new RegExp(`\\b${MONTH}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:\\s*,?\\s*(\\d{4}))?`, 'gi'))) {
    add(m[3] ? Number(m[3]) : null, monthIndex(m[1]), Number(m[2]));
  }
  // 20/12, 20.12.2026, 20-12-26 (not a clock time such as 10.30 am)
  for (const m of text.matchAll(/(?<![\d:.])(\d{1,2})[/.\-](\d{1,2})(?:[/.\-](\d{2,4}))?(?![\d:])(?!\s*(?:am|pm|hrs?|hours?|h)\b)/gi)) {
    add(m[3] ? Number(m[3]) : null, Number(m[2]) - 1, Number(m[1]));
  }
  return [...found].sort();
}

// ---------------------------------------------------------------- ship and places

const compact = (s: string) => s.toUpperCase().replace(/[^A-Z]/g, '');

/** Does the text name this ship, in any of its spellings? */
export function mentionsShip(text: string, shipKey: string): boolean {
  const want = compact(shipKey);
  if (!want) return false;
  if (want.length >= 6 && compact(text).includes(want)) return true;
  const tol = spellingTolerance(want.length);
  return findShipMentions(text, [shipKey]).some((m) => {
    const got = compact(m.key);
    return got === want || (tol > 0 && Math.abs(got.length - want.length) <= tol && editDistance(got, want) <= tol);
  });
}

/** The ports a text names, by name, spelling or short code. */
export function placesIn(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/[A-Za-z]{3,}/g)) {
    const port = matchPort(m[0]);
    if (port) out.add(port);
  }
  return [...out];
}

// ---------------------------------------------------------------- the match

/** The words of the post the alert shows: the line that says the tickets are released. */
function snippetOf(text: string): string {
  const lines = text.split(/\n+/).map((l) => l.replace(/\*+/g, '').trim()).filter(Boolean);
  const line = lines.find((l) => TICKET.test(l) && RELEASE.test(l) && !NOT_RELEASE.test(l)) ?? lines.find((l) => TICKET.test(l)) ?? lines[0] ?? '';
  return line.length > 200 ? `${line.slice(0, 197)}…` : line;
}

/** A long post is looked at a paragraph at a time, so two unrelated notices are not mixed. */
function unitsOf(text: string): string[] {
  if (text.length <= 1200) return [text];
  return text.split(/\n\s*\n/).map((p) => p.trim()).filter((p) => p.length > 0).map((p) => p.slice(0, 1200));
}

/**
 * Whether a piece of text announces the release of tickets the watch is waiting for.
 * - the text says tickets are released / opened / on sale;
 * - the ship is named (when the watch names one);
 * - a day is checked only when the text states days: it must name the travel day, or none at all
 *   (then it still counts, marked "date not stated");
 * - a place is required only when the watch lists some: the text must name at least one.
 */
export function matchTicketRelease(text: string, watch: TicketWatchSpec, posted: Date): TicketMatch | null {
  for (const unit of unitsOf(text)) {
    if (!isTicketRelease(unit)) continue;
    if (watch.shipKey && !mentionsShip(unit, watch.shipKey)) continue;
    const named = placesIn(unit);
    const wantedPlaces = watch.places.filter((p) => named.includes(p));
    if (watch.places.length > 0 && wantedPlaces.length === 0) continue;
    const days = datesIn(unit, posted);
    if (watch.travelDate && days.length > 0 && !days.includes(watch.travelDate)) continue;
    return { snippet: snippetOf(unit), dateStated: days.length > 0, places: wantedPlaces };
  }
  return null;
}

// ---------------------------------------------------------------- what is new on a website

const norm = (line: string) => line.toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * The passages of a website that were not there last time: each changed line with a couple of lines
 * around it, so a ship named in one line and "tickets released" in the next are read together.
 */
export function changedPassages(oldText: string, newText: string, context = 2, max = 25): string[] {
  const before = new Set(oldText.split(/\n+/).map(norm).filter(Boolean));
  const lines = newText.split(/\n+/).map((l) => l.trim()).filter((l) => l.length > 2);
  const changed: number[] = [];
  lines.forEach((l, i) => {
    if (!before.has(norm(l))) changed.push(i);
  });
  const out: string[] = [];
  let i = 0;
  while (i < changed.length && out.length < max) {
    let start = Math.max(0, changed[i] - context);
    let end = Math.min(lines.length - 1, changed[i] + context);
    while (i + 1 < changed.length && changed[i + 1] - context <= end + 1) {
      i += 1;
      end = Math.min(lines.length - 1, changed[i] + context);
    }
    out.push(lines.slice(start, end + 1).join('\n').slice(0, 1500));
    i += 1;
  }
  return out;
}

// ---------------------------------------------------------------- the words of the alert

/** Is the watch still worth watching? A watch for a day stops the day after. */
export function ticketWatchStatus(w: { travelDate: string | null }, today: string): 'watching' | 'ended' {
  if (!w.travelDate) return 'watching';
  const next = new Date(`${w.travelDate}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return today >= next.toISOString().slice(0, 10) ? 'ended' : 'watching';
}

/** How a watch reads in a list and in a notification: "MV Corals · 20 Dec · Kochi, Kavaratti". */
export function describeWatch(w: { shipName: string | null; travelDate: string | null; places: string[] }, prettyDate: (d: string) => string): string {
  const parts = [w.shipName ?? 'Any ship'];
  parts.push(w.travelDate ? prettyDate(w.travelDate) : 'any date');
  if (w.places.length > 0) parts.push(w.places.join(', '));
  return parts.join(' · ');
}
