/**
 * Ship tracker — the pure part: reading ship movements out of Telegram posts and working out
 * where a ship is now, where it goes next and where it has been. No database, no network, so it
 * is tested under Node in scripts/test-logic.ts. The database part is in shipTracker.ts.
 *
 * Everything shown comes from what a post says. A time is only ever the one written in the post,
 * read relative to when the post was made ("today 0640hrs" in a post made on 2 Dec is 2 Dec 06:40).
 */

export type ShipEventKind = 'departed' | 'arrived' | 'eta' | 'etd' | 'at';

export interface ShipEvent {
  /** Normalized key: upper-case letters and spaces, no prefix. "MT. THILAAKKKAM" → "THILAAKKKAM". */
  shipKey: string;
  /** As written, tidied: "MT Thilaakkkam". */
  shipName: string;
  kind: ShipEventKind;
  port: string;
  /** Where it is heading, when the post says ("departed Beypore to Androth"). */
  toPort?: string | null;
  /** ISO time the post gives for this movement, or null when it gives none. */
  at: string | null;
  /** Whether a clock time was given (false: only a day). */
  timeKnown: boolean;
  messageId: string;
  /** When the post was made (ISO). */
  postedAt: string;
  channel: string;
  /** The words the movement was read from. */
  snippet: string;
  source: 'rule' | 'ai';
}

// ---------------------------------------------------------------- ports

/** Ports and islands, with the spellings and short codes the channels use. */
export const PORTS: Record<string, string[]> = {
  Kochi: ['kochi', 'cochin', 'cok', 'ekm', 'ernakulam'],
  Beypore: ['beypore', 'bpr', 'beypur'],
  Mangalore: ['mangalore', 'mangaluru', 'mng', 'mlr'],
  Kavaratti: ['kavaratti', 'kavarathi', 'kavaratty', 'kvt'],
  Agatti: ['agatti', 'agathi', 'agx', 'agt'],
  Minicoy: ['minicoy', 'minicoi', 'mcy', 'maliku'],
  Kalpeni: ['kalpeni', 'kalpani', 'klp', 'kpn'],
  Androth: ['androth', 'andrott', 'androt', 'adr'],
  Amini: ['amini', 'ameeni', 'amn'],
  Kadmat: ['kadmat', 'kadmath', 'kdt'],
  Kiltan: ['kiltan', 'kilthan', 'kiltn', 'klt'],
  Chetlat: ['chetlat', 'chetlath', 'chetlet', 'ctl', 'cht'],
  Bitra: ['bitra', 'btr'],
  Bangaram: ['bangaram'],
  Suheli: ['suheli'],
};

const ALIAS: Map<string, string> = new Map(
  Object.entries(PORTS).flatMap(([name, aliases]) => aliases.map((a) => [a, name] as [string, string]))
);

/** Edit distance, for spellings that are one or two letters off. */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

/** The port a word names, or null. Exact spellings and codes first; a long word may be a letter or two off. */
const portCache = new Map<string, string | null>();
export function matchPort(word: string): string | null {
  const w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return null;
  const cached = portCache.get(w);
  if (cached !== undefined) return cached;
  const found = findPort(w);
  if (portCache.size > 20000) portCache.clear();
  portCache.set(w, found);
  return found;
}

function findPort(w: string): string | null {
  const exact = ALIAS.get(w);
  if (exact) return exact;
  if (w.length < 5) return null;
  for (const [alias, name] of ALIAS) {
    if (alias.length < 5) continue;
    if (editDistance(w, alias) <= (w.length >= 7 ? 2 : 1)) return name;
  }
  return null;
}

// ---------------------------------------------------------------- ships

/**
 * A ship's prefix and the name after it. The prefix starts with a capital M (or is HSC/LCT) and its
 * letters are joined or split by a dot: "MV", "M.V.", "MT.", "MSV.". Lower-case "m" is left alone,
 * or "I'm told" and "a.m. tomorrow" would read as ships called "Old" and "Omorrow". A name stays on
 * one line.
 */
const PREFIX = /(?:^|[^A-Za-z])(M\.?\s?S\.?\s?V|M\.?\s?[Vv]|M\.?\s?[Tt]|HSC|LCT)(?![A-Za-z])\.?[ \t]*[*:\-]?[ \t]*\*?[ \t]*([A-Za-z][A-Za-z'\-]*(?:[ \t]+[A-Za-z][A-Za-z'\-]*){0,3})/g;

/** Words that end a ship's name. */
const NAME_STOP = new Set([
  'departed', 'deptd', 'dept', 'depart', 'departs', 'departing', 'arrived', 'arrd', 'arrive', 'arrives', 'arriving', 'reached',
  'reach', 'eta', 'etd', 'sailed', 'sail', 'sails', 'sailing', 'left', 'leaves', 'will', 'is', 'was', 'has', 'have', 'at', 'from',
  'to', 'today', 'tomorrow', 'tonight', 'yesterday', 'operations', 'operation', 'schedule', 'on', 'for', 'with', 'and', 'hrs',
  'hr', 'expected', 'berthed', 'anchored', 'the', 'cargo', 'passenger', 'passengers', 'voyage', 'trip', 'master', 'morning',
  'evening', 'night', 'cancelled', 'canceled', 'delayed', 'shifted', 'in', 'via', 'service', 'ship', 'vessel', 'now',
  // Words a notice puts after a ship's name that are never part of it ("MV Lakshadweep Sea Revised schedule").
  'revised', 'revision', 'rev', 'departure', 'departures', 'arrival', 'arrivals', 'arr', 'dep', 'programme', 'program',
  'prog', 'tentative', 'timing', 'timings', 'time', 'times', 'date', 'dated', 'details', 'detail', 'update', 'updated',
  'updates', 'status', 'position', 'report', 'notice', 'information', 'info', 'plan', 'planned', 'rescheduled', 'postponed',
  'preponed', 'changed', 'change', 'modified', 'new', 'latest', 'sch', 'no', 'number', 'pax', 'ticket', 'tickets',
  'booking', 'bookings', 'counter', 'ex', 'also', 'which', 'that', 'as', 'by', 'after', 'before', 'due', 'are', 'be', 'not',
  'cancellation', 'extra', 'additional', 'special', 'route', 'round', 'onward', 'return', 'service', 'services', 'movement',
  'movements', 'sailings', 'trips', 'voyages', 'or', 'of', 'it', 'its', 'this', 'next', 'last', 'first', 'second', 'third',
  'am', 'pm', 'p', 'a', 'm', 'v', 'ms', 'mt', 'mv', 'msv', 'hsc', 'only', 'again', 'still', 'yet', 'please', 'kindly', 'note',
  // What a port notice says about a vessel's work: never part of its name.
  'alongside', 'cast', 'towed', 'tow', 'towing', 'towage', 'reg', 'regd', 'registration', 'registered', 'berth', 'berthing',
  'jetty', 'wharf', 'quay', 'harbour', 'harbor', 'dock', 'docking', 'drydock', 'anchorage', 'roads', 'outer', 'inner', 'off',
  'out', 'back', 'returned', 'returning', 'resumed', 'resume', 'resuming', 'commenced', 'commence', 'completed', 'complete',
  'loading', 'loaded', 'unloading', 'unloaded', 'discharging', 'discharged', 'discharge', 'cleared', 'clearing', 'awaiting',
  'waiting', 'proceeding', 'proceeds', 'proceeded', 'proceed', 'bound', 'enroute', 'underway', 'stranded', 'grounded',
  'aground', 'sank', 'sunk', 'fire', 'incident', 'accident', 'breakdown', 'repair', 'repairs', 'repaired', 'stuck', 'held',
  'detained', 'released', 'allowed', 'permitted', 'permission', 'approved', 'approval', 'handed', 'handing', 'taken', 'take',
  'taking', 'took', 'sent', 'send', 'shifting', 'moved', 'moving', 'move', 'moves', 'stopped', 'stop', 'halted', 'suspended',
  'resumption', 'passage', 'transit', 'crossing', 'crossed', 'entered', 'entering', 'exited', 'exit', 'enters', 'during',
  'while', 'since', 'until', 'till', 'upto', 'about', 'around', 'near', 'nearby', 'beyond', 'outside', 'inside', 'under',
  'over', 'upon', 'into', 'onto', 'against', 'between', 'among', 'when', 'where', 'then', 'than', 'but', 'if', 'so', 'we',
  'you', 'they', 'he', 'she', 'our', 'your', 'their', 'all', 'any', 'some', 'many', 'few', 'both', 'each', 'every', 'other',
  'others', 'vessels', 'ships', 'boats', 'boat', 'craft', 'crew', 'staff', 'office', 'officer', 'port', 'ports', 'island',
  'islands', 'harbours', 'passengers', 'cargoes', 'oil', 'fuel', 'water', 'diesel',
  // Seen after names in the channel's posts: position words, work words, registration letters.
  'along', 'side', 'boarding', 'mooring', 'moored', 'moor', 'utl', 'dptd', 'dpt', 'depd', 'dep', 'dpd', 'deptd', 'clr', 'clt',
  'mng', 'bdi', 'ttn', 'aulm', 'avog', 'aupg', 'cob', 'lcmf', 'position', 'vsl', 'vsls', 'shedule', 'sheduled', 'scheduled',
  'abstract', 'list', 'listt', 'name', 'names', 'pdf', 'jpg', 'balance', 'bal', 'speed', 'kts', 'knots', 'nm', 'nos',
  'revised', 'heading', 'headed', 'now', 'just', 'ready', 'started', 'start', 'starts', 'finished', 'finish', 'ended',
  'work', 'works', 'operation', 'operations', 'operating', 'unloading', 'loading', 'berthing', 'anchoring', 'anchor',
  'dropped', 'drop', 'reached', 'reaches', 'sailed', 'lying', 'lies', 'present', 'currently', 'today', 'yesterday',
  'tonight', 'morning', 'evening', 'night', 'afternoon', 'noon', 'midnight', 'hours', 'min', 'mins', 'minutes', 'days',
  'day', 'seaport', 'dprtd', 'deprtd', 'dprt', 'casted', 'castoff', 'amended', 'reversed', 'deprted', 'boarded', "today's", 'todays',
  'sinked', 'sinking', 'sunk', 'contact', 'ttn', 'biypo', 'bypo',
]);

/** Words that are never a ship's name, even as its first word ("HSC vessels will sail"). */
const NOT_A_NAME = new Set([
  'vessels', 'vessel', 'ships', 'ship', 'boats', 'boat', 'craft', 'services', 'service', 'operations', 'operation',
  'schedule', 'schedules', 'passenger', 'passengers', 'cargo', 'crew', 'movement', 'movements', 'notice', 'notices',
  'information', 'status', 'update', 'updates', 'the', 'all', 'and', 'for', 'will', 'from', 'to', 'at', 'on', 'in', 'of',
  'is', 'are', 'was', 'were', 'has', 'have', 'been', 'being', 'that', 'this', 'these', 'those', 'with', 'without',
  'shedule', 'position', 'vsl', 'vsls', 'name', 'abstract', 'list', 'hsc', 'msv', 'mv', 'mt', 'lct', 'ms', 'departure', 'arrival', 'departed', 'arrived', 'eta', 'etd', 'today', 'tomorrow', 'tonight', 'yesterday', 'sailing',
  'sailings', 'trip', 'trips', 'voyage', 'voyages', 'timing', 'timings', 'time', 'times', 'date', 'dates', 'no', 'not',
]);

/** Spellings the channels use for the ships they name most, mapped to the ship's key. */
const SHIP_ALIASES: Record<string, string> = {
  // High-speed craft
  'SKIPJAK': 'SKIP JACK', 'SKIP': 'SKIP JACK', 'SKIPJACK': 'SKIP JACK', 'SKIP J': 'SKIP JACK', 'SKIPJ': 'SKIP JACK',
  'CHERIYA PANI': 'CHERIYAPANI', 'CHERIAPANI': 'CHERIYAPANI', 'C PANI': 'CHERIYAPANI', 'CPANI': 'CHERIYAPANI', 'CHERIYA': 'CHERIYAPANI',
  'VALIYA PANI': 'VALIYAPANI', 'V PANI': 'VALIYAPANI', 'VPANI': 'VALIYAPANI', 'VALIAPANI': 'VALIYAPANI', 'VALIYA': 'VALIYAPANI',
  'BLUE': 'BLUE MARLIN', 'BLU': 'BLUE MARLIN', 'BLU M': 'BLUE MARLIN', 'BLUM': 'BLUE MARLIN', 'BLUE M': 'BLUE MARLIN', 'BLUEM': 'BLUE MARLIN',
  'BLACK': 'BLACK MARLIN', 'BLK': 'BLACK MARLIN', 'BLK M': 'BLACK MARLIN', 'BLKM': 'BLACK MARLIN', 'BLACK M': 'BLACK MARLIN', 'BLACKM': 'BLACK MARLIN',
  'BLACKMARLIN': 'BLACK MARLIN',
  // Passenger and cargo ships
  'ARABIANSEA': 'ARABIAN SEA', 'ARABIAN': 'ARABIAN SEA',
  'LAK SEA': 'LAKSHADWEEP SEA', 'LSEA': 'LAKSHADWEEP SEA', 'L SEA': 'LAKSHADWEEP SEA', 'LAK': 'LAKSHADWEEP SEA', 'LAKSHADWEEP': 'LAKSHADWEEP SEA',
  'CRLS': 'CORALS', 'CRLAS': 'CORALS', 'CORLAS': 'CORALS', 'LAGNS': 'LAGOONS', 'LGNS': 'LAGOONS', 'LGN': 'LAGOONS',
  'ELI KALPENI': 'ELIKALPENI', 'ELLI KALPENI': 'ELIKALPENI', 'ELI': 'ELIKALPENI', 'ELLI': 'ELIKALPENI',
  'GANGA': 'GANGA LPG', 'EMRESS': 'EMPRESS',
  'SAVAITHOKLY': 'SAVAI TOKALI', 'SAVAI GOGLY': 'SAVAI TOKALI',
  'BADARIYA': 'AL BADRIYA', 'BADRIYA': 'AL BADRIYA', 'ALBADARIYA': 'AL BADRIYA', 'BADARIYA II': 'AL BADRIYA',
  'GOPIKA SHRI': 'GOPIKA SREE', 'GOPIKA SHREE': 'GOPIKA SREE', 'GOPIKA SHRE': 'GOPIKA SREE', 'GOPIKASHREE': 'GOPIKA SREE',
  'GOPIKASHRI': 'GOPIKA SREE', 'GOPIKASREE': 'GOPIKA SREE', 'GOPIA SHRI': 'GOPIKA SREE', 'GOPIASHRI': 'GOPIKA SREE',
  'DEEPADHARSHAN': 'DWEEP DARSHAN', 'DEEPDARSHAN': 'DWEEP DARSHAN', 'DEEP DARSHAN': 'DWEEP DARSHAN', 'DEEPA DARSHAN': 'DWEEP DARSHAN',
  'DEEPA DHARSHAN': 'DWEEP DARSHAN', 'DWEEPADHARSHAN': 'DWEEP DARSHAN', 'DWEEPADARSHAN': 'DWEEP DARSHAN', 'DEEPDHARSHAN': 'DWEEP DARSHAN',
  'DEEPADARSHAN': 'DWEEP DARSHAN', 'DWEEPDARSHAN': 'DWEEP DARSHAN', 'DEEP DHARSHAN': 'DWEEP DARSHAN', 'DEEPADARSHINI': 'DWEEP DARSHAN',
  'SHYLESWAR': 'SAILESHWAR', 'SHAILESWAR': 'SAILESHWAR', 'SHAILASHER': 'SAILESHWAR', 'SAILASURE': 'SAILESHWAR', 'SAILESHWER': 'SAILESHWAR',
  'SALESWAR': 'SAILESHWAR', 'SHAILASHWAR': 'SAILESHWAR',
  'SHRIMURUGAN THUNAI': 'MURUGAN THUNAI', 'MURUGANTHUNAI': 'MURUGAN THUNAI', 'MURUGAN THUNAI': 'MURUGAN THUNAI',
  'NOORE HABEEBI': 'NOORE AL HABEEBI', 'AL NOORE HABIBI': 'NOORE AL HABEEBI', 'NOORIE AL HABEEBI': 'NOORE AL HABEEBI', 'NOORE AL HABEEB': 'NOORE AL HABEEBI',
  'UMMER FAROOQUE': 'UMMER FAROOK', 'UMERFAR': 'UMMER FAROOK',
  'ELLIKALPALENI': 'ELIKALPENI', 'ELLIKELLPENI': 'ELIKALPENI', 'ELIKLP': 'ELIKALPENI',
  'BLAK': 'BLACK MARLIN', 'BALCK': 'BLACK MARLIN', 'BLK MARLINE': 'BLACK MARLIN', 'BLUUE': 'BLUE MARLIN',
  'CHARPANI': 'CHERIYAPANI', 'VALAIPANI': 'VALIYAPANI',
  'SAVAI THOKLY': 'SAVAI TOKALI', 'SAVAI THOKALI': 'SAVAI TOKALI', 'LPG GANGA': 'GANGA LPG',
};

/** A ship's name is at most this many words ("Sagar Yuvaraj", "Lakshadweep Sea", "Savai Tokali"). */
const MAX_NAME_WORDS = 3;

const titleCase = (s: string) => s.toLowerCase().replace(/\b[a-z]/g, (ch) => ch.toUpperCase());

export function shipKeyOf(name: string): string {
  return name.toUpperCase().replace(/[^A-Z ]/g, ' ').replace(/\s+/g, ' ').trim();
}

function prefixOf(raw: string): string {
  const p = raw.toUpperCase().replace(/[^A-Z]/g, '');
  return p === 'MSV' || p === 'MT' || p === 'HSC' || p === 'LCT' ? p : 'MV';
}

/**
 * How many letters a spelling may be off and still be the same ship. Sister ships differ by a few
 * letters ("Sagar Samraj", "Sagar Yuvaraj"), so only long names get three.
 */
export const spellingTolerance = (len: number) => (len >= 13 ? 3 : len >= 8 ? 2 : len >= 5 ? 1 : 0);

/** The longest known name the words of `key` begin with, spelled close enough, or null. */
function startsWithKnown(key: string, known: string[]): string | null {
  const words = key.split(' ');
  let best: string | null = null;
  let bestWords = 0;
  for (const k of known) {
    const kc = k.replace(/ /g, '');
    for (let n = Math.min(words.length, k.split(' ').length + 1); n >= 1; n--) {
      const joined = words.slice(0, n).join('');
      const tol = spellingTolerance(Math.min(joined.length, kc.length));
      if (Math.abs(joined.length - kc.length) <= tol && editDistance(joined, kc) <= tol) {
        if (n > bestWords) { best = k; bestWords = n; }
        break;
      }
    }
  }
  return best;
}

const closeWord = (a: string, b: string) =>
  b.length < 5 ? a === b : Math.abs(a.length - b.length) <= 2 && editDistance(a, b) <= (b.length >= 8 ? 2 : 1);

let indexFor: string[] | null = null;
let indexCache = new Map<string, { key: string; parts: string[] }[]>();
/** Known names by first letter, built once per list. A one-word name must be distinctive, and one called after an island needs its prefix. */
function knownIndex(known: string[]): Map<string, { key: string; parts: string[] }[]> {
  if (indexFor === known) return indexCache;
  const map = new Map<string, { key: string; parts: string[] }[]>();
  for (const key of known) {
    const parts = key.split(' ');
    if (parts[0].length < 5) continue;
    if (parts.length === 1 && matchPort(parts[0])) continue;
    const list = map.get(parts[0][0]) ?? [];
    // Longer names first, so "Sagar Yuvaraj" is tried as a whole.
    list.push({ key, parts });
    list.sort((a, b) => b.parts.length - a.parts.length);
    map.set(parts[0][0], list);
  }
  indexFor = known;
  indexCache = map;
  firstWordCache.clear();
  return map;
}

/** The known names a word could start, remembered per word: the same words come up again and again. */
const firstWordCache = new Map<string, { key: string; parts: string[] }[]>();
function firstWordMatches(word: string, index: Map<string, { key: string; parts: string[] }[]>) {
  const cached = firstWordCache.get(word);
  if (cached) return cached;
  const list = (index.get(word[0]) ?? []).filter(({ parts }) => closeWord(word, parts[0]));
  if (firstWordCache.size > 20000) firstWordCache.clear();
  firstWordCache.set(word, list);
  return list;
}

export interface ShipMention {
  key: string;
  name: string;
  index: number;
  end: number;
}

/**
 * Ships named in a piece of text: "MV Corals", "MT. THILAAKKKAM", "MSV.SAVAI TOKALI", and names
 * already known without their prefix ("Thilakkam", a close spelling of a known ship).
 */
export function findShipMentions(text: string, known: string[] = []): ShipMention[] {
  const out: ShipMention[] = [];
  PREFIX.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = PREFIX.exec(text))) {
    const prefixAt = m.index + m[0].indexOf(m[1]);
    // "50MT Cement", "02 MT Bike": a weight, not a ship.
    if (/\d[ .]?$/.test(text.slice(Math.max(0, prefixAt - 3), prefixAt))) continue;
    const words = m[2].split(/\s+/);
    const kept: string[] = [];
    // In a line that mixes capitals and small letters a name is written with capitals ("HSC vessels"
    // is not a ship, "HSC Skipjack alongside" is HSC Skipjack). A line wholly in capitals, or wholly
    // in small letters, gives no such hint.
    const mixed = /[A-Z]/.test(text) && /[a-z]/.test(text.replace(/\b(?:[A-Z][a-z]*)/g, ''));
    for (let i = 0; i < words.length; i++) {
      const w = words[i].replace(/[^A-Za-z'\-]/g, '').replace(/^[-']+|[-']+$/g, '');
      const lower = w.toLowerCase();
      if (mixed && i === 0 && /^[a-z]/.test(w)) break;
      // The first word is the name ("MV Kavaratti" is a ship, though Kavaratti is also an island) unless it is plainly not one.
      const startsAlias = i === 0 && words.length > 1 && !!SHIP_ALIASES[shipKeyOf(`${w} ${words[1]}`)];
      if (i === 0 && !startsAlias && ((NAME_STOP.has(lower) && lower.length >= 4 && lower !== 'island') || NOT_A_NAME.has(lower) || lower.replace(/'/g, '').length < 3 || /'(m|s|t|ll|re|ve|d)$/.test(lower))) break;
      // An island is a ship's name only for a ship we know ("MV Kavaratti"); "HSC Kochi" is a stray word.
      if (i === 0 && matchPort(lower) && !known.includes(shipKeyOf(w)) && !fleetShipKeys().includes(shipKeyOf(w))) break;
      if (i > 0 && (NAME_STOP.has(lower) || matchPort(lower))) break;
      if (!w) break;
      kept.push(w);
      if (kept.length === MAX_NAME_WORDS) break;
    }
    if (kept.length === 0) continue;
    let key = shipKeyOf(kept.join(' '));
    // A name that starts with a ship already known is that ship, whatever follows it.
    const knownStart = startsWithKnown(key, [...known, ...fleetShipKeys()]);
    if (knownStart && knownStart !== key) {
      // Keep as many written words as made up the known name.
      const kc = knownStart.replace(/ /g, '');
      let n = kept.length;
      for (let i = 1; i <= kept.length; i++) {
        const joined = kept.slice(0, i).join('').toUpperCase();
        if (editDistance(joined, kc) <= Math.max(1, Math.round(kc.length / 4))) { n = i; break; }
      }
      kept.splice(n);
      key = knownStart;
    }
    // "Shree Murugan Thunai" and "Murugan Thunai" are one vessel.
    const stripped = key.replace(/^(?:SHREE|SHRI|SRI|SREE|SHRE) (?=\S{5})/, '');
    if (stripped !== key && !fleetShipKeys().includes(key)) key = stripped;
    const alias = SHIP_ALIASES[key];
    if (alias) key = alias;
    if (!key || key.length < 3) continue;
    const start = m.index + m[0].indexOf(m[1]);
    out.push({ key, name: `${prefixOf(m[1])} ${titleCase(kept.join(' '))}`, index: start, end: m.index + m[0].length });
  }
  // Known ships named without a prefix: every word of the name, in order, each spelled close enough.
  if (known.length === 0) return out.sort((a, b) => a.index - b.index);
  const index = knownIndex(known);
  const words: { w: string; index: number; end: number }[] = [];
  const re = /[A-Za-z']+/g;
  let wm: RegExpExecArray | null;
  while ((wm = re.exec(text))) words.push({ w: wm[0].toUpperCase().replace(/'/g, ''), index: wm.index, end: wm.index + wm[0].length });
  for (let i = 0; i < words.length; i++) {
    const first = words[i].w;
    if (first.length < 5) continue;
    const candidates = firstWordMatches(first, index);
    if (candidates.length === 0) continue;
    for (const { key, parts } of candidates) {
      if (i + parts.length > words.length) continue;
      if (!parts.every((p, j) => j === 0 || closeWord(words[i + j].w, p))) continue;
      const from = words[i].index;
      if (out.some((o) => from >= o.index && from < o.end)) continue;
      const end = words[i + parts.length - 1].end;
      out.push({ key, name: titleCase(text.slice(from, end)), index: from, end });
      break;
    }
  }
  return out.sort((a, b) => a.index - b.index);
}

/**
 * Ships the channels often name without their prefix. Only names: they let "Cheriyapani ETD Kochi"
 * be read. Ships not listed here are still found when a post gives their prefix.
 */
export const KNOWN_SHIPS: string[] = [
  'HSC Cheriyapani', 'HSC Valiyapani', 'HSC Parali', 'HSC Black Marlin', 'HSC Blue Marlin', 'HSC Skip Jack', 'HSC Bitra',
  'MV Arabian Sea', 'MV Lagoons', 'MV Corals', 'MV Lakshadweep Sea', 'MV Amindivi', 'MV Minicoy', 'MV Laccadives',
  'MV Thinnakara', 'MV Kavaratti', 'MV Bharat Seema', 'MV Elikalpeni', 'MV Sagar Samraj', 'MV Sagar Yuvaraj', 'MV Empress',
  'MT Thilaakkam', 'MSV Savai Tokali',
];

/** Passenger vessels, the ones tickets are sold for: MV and HSC. Tankers (MT) and sailing vessels (MSV) are not. */
export const isPassengerShip = (name: string | null | undefined): boolean => /^(MV|HSC)\s/i.test((name ?? '').trim());

/**
 * Vessels the channel names again and again, with the spelling to show. They are used to join
 * misspellings and to show the right name, but only found where the post gives the prefix.
 */
export const FLEET_SHIPS: string[] = [
  'MV Ubaidulla', 'MV Kodithala', 'MV Cheriyam', 'MV Ganga LPG', 'MT Kalpitti', 'MT Althaf', 'MT Ummer Farook',
  'MSV Moula', 'MSV Beefathima', 'MSV Jeelani', 'MSV Mandovi', 'MSV Grace', 'MSV Marine Line',
  'MSV Imam Shafi', 'MSV Mariya Matha', 'MSV Sarkar', 'MSV Bismi', 'MSV Diksha Chandini', 'MSV Al-Badriya', 'MSV Arvil',
  'MSV Saraswathi', 'MSV Subaida', 'MSV Aadesh', 'MSV Shalom', 'MSV Island Mubarak', 'MSV Jpv Star', 'MSV Jesus Heart',
  'MSV Tharun Velan', 'MSV Infant Jesus', 'MSV Bariya', 'MSV Subaitha', 'MSV Al-Sattari', 'MSV Meetpar', 'MSV Kavya',
  'MSV Noore Al Kadiri', 'MSV Baudisha', 'MSV Salamathi', 'MSV Karuppa Muthuamman', 'MSV Gopika Sree', 'MSV Dariya Bahadur',
  'MSV Dweep Darshan', 'MSV Saileshwar', 'MSV Jai Ganesh', 'MSV Rs-Kamali', 'MSV Salva Saraswathi', 'MSV Oliya', 'MSV Al Karimi', 'MSV Kaviya',
  'MSV Hasbunallah', 'MSV Rajam', 'MSV Murugan Thunai', 'MSV Parashakthi', 'MSV Noore Al Habeebi', 'MSV Pradeep', 'MSV Sarvani',
  'MSV Varatharajan', 'MSV Sea Prince', 'MSV Jal Jyothi',
];

const dropPrefix = (n: string) => shipKeyOf(n.replace(/^(MV|MT|MSV|HSC|LCT) /, ''));
let bareKeys: string[] | null = null;
let allKeys: string[] | null = null;
/** Ships that are also found by name alone, without their prefix. */
export function seedShipKeys(): string[] {
  return (bareKeys ??= KNOWN_SHIPS.map(dropPrefix));
}
/** Every ship the app knows by name, for joining spellings. */
export function fleetShipKeys(): string[] {
  return (allKeys ??= [...KNOWN_SHIPS, ...FLEET_SHIPS].map(dropPrefix));
}

// ---------------------------------------------------------------- times

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * The time a phrase gives, read relative to when the post was made (local time):
 * "today 0640hrs", "tomorrow 2100 hrs", "2130", "02/2100" (day 2 at 21:00), "02/12/0545"
 * (2 Dec at 05:45), "02.12.2026", "6.30 pm". Null when it names no day and no time.
 */
export function parseShipTime(phrase: string, posted: Date): { at: Date; timeKnown: boolean; dayGiven: boolean } | null {
  let text = ` ${phrase.toLowerCase()} `;
  let day: number | null = null;
  let month: number | null = null;
  let year: number | null = null;
  let hour: number | null = null;
  let minute = 0;
  let offset: number | null = null;

  if (/\btomorrow\b|\btmrw\b/.test(text)) offset = 1;
  else if (/\byesterday\b/.test(text)) offset = -1;
  else if (/\btoday\b|\btonight\b|\bthis (morning|evening|afternoon|night)\b/.test(text)) offset = 0;

  const validTime = (hhmm: string) => {
    const h = Number(hhmm.slice(0, 2));
    const mi = Number(hhmm.slice(2));
    return h <= 23 && mi <= 59 ? [h, mi] : null;
  };

  // dd/mm/hhmm, e.g. 02/12/0545
  let m = text.match(/(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})(?!\d)/);
  if (m && Number(m[3]) < 1900 && validTime(m[3])) {
    day = Number(m[1]);
    month = Number(m[2]);
    [hour, minute] = validTime(m[3])!;
    text = text.replace(m[0], ' ');
  } else {
    // dd/mm/yyyy or dd.mm.yy
    m = text.match(/(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})(?!\d)/);
    if (m) {
      day = Number(m[1]);
      month = Number(m[2]);
      const y = Number(m[3]);
      year = y < 100 ? 2000 + y : y;
      text = text.replace(m[0], ' ');
    }
  }
  // dd/hhmm, e.g. 02/2100
  if (day === null) {
    m = text.match(/(?:^|[^\d])(\d{1,2})\/(\d{4})(?!\d)/);
    if (m && validTime(m[2])) {
      day = Number(m[1]);
      [hour, minute] = validTime(m[2])!;
      text = text.replace(m[0], ' ');
    }
  }
  // dd/mm
  if (day === null) {
    m = text.match(/(?:^|[^\d])(\d{1,2})[\/.](\d{1,2})(?![\d\/.])/);
    if (m && Number(m[2]) >= 1 && Number(m[2]) <= 12) {
      day = Number(m[1]);
      month = Number(m[2]);
      text = text.replace(m[0], ' ');
    }
  }
  if (hour === null) {
    // 6.30 pm, 06:40, 9 am
    m = text.match(/(?:^|[^\d])(\d{1,2})[:.](\d{2})\s*(am|pm|a\.m\.|p\.m\.)?(?!\d)/);
    if (m && Number(m[1]) <= 23 && Number(m[2]) <= 59) {
      hour = Number(m[1]);
      minute = Number(m[2]);
      if (m[3]?.startsWith('p') && hour < 12) hour += 12;
      if (m[3]?.startsWith('a') && hour === 12) hour = 0;
    } else {
      m = text.match(/(?:^|[^\d])(\d{1,2})\s*(am|pm)\b/);
      if (m && Number(m[1]) >= 1 && Number(m[1]) <= 12) {
        hour = Number(m[1]) % 12 + (m[2] === 'pm' ? 12 : 0);
        minute = 0;
      } else {
        // 0640hrs, 2130 hrs, 2130
        m = text.match(/(?:^|[^\d])(\d{4})\s*(hrs?|hours|h)?(?![\d])/);
        if (m && validTime(m[1]) && (m[2] || !/^(19|20)\d\d$/.test(m[1]))) [hour, minute] = validTime(m[1])!;
      }
    }
  }

  if (day === null && hour === null && offset === null) return null;

  let base = new Date(posted.getFullYear(), posted.getMonth(), posted.getDate());
  if (day !== null) {
    if (month !== null) {
      base = new Date(year ?? posted.getFullYear(), month - 1, day);
      // A date written without a year near the turn of the year: pick the nearer one.
      if (year === null) {
        const alt = new Date(base.getFullYear() + (base.getTime() < posted.getTime() - 200 * 864e5 ? 1 : 0), month - 1, day);
        base = alt;
      }
    } else {
      // Day of the month only: the one nearest the post (it may be next month's).
      let best: Date | null = null;
      for (const dm of [-1, 0, 1]) {
        const cand: Date = new Date(posted.getFullYear(), posted.getMonth() + dm, day);
        if (cand.getDate() !== day) continue;
        if (!best || Math.abs(cand.getTime() - posted.getTime()) < Math.abs(best.getTime() - posted.getTime())) best = cand;
      }
      base = best ?? base;
    }
  } else if (offset !== null) {
    base = new Date(base.getFullYear(), base.getMonth(), base.getDate() + offset);
  }
  const at = new Date(base.getFullYear(), base.getMonth(), base.getDate(), hour ?? 0, hour === null ? 0 : minute, 0, 0);
  return { at, timeKnown: hour !== null, dayGiven: day !== null || offset !== null };
}

// ---------------------------------------------------------------- reading a post

const VERBS: { kind: ShipEventKind; re: RegExp }[] = [
  { kind: 'etd', re: /\b(etd|will (?:depart|sail|leave)|departs|departing|departure|sails|sailing from|leaving)\b/gi },
  { kind: 'departed', re: /\b(departed|deptd|dept\.?|dptd|dpt\.?|dpd|depd|sailed|left|sailed out|cast(?:ed)? off|slipped)\b/gi },
  { kind: 'eta', re: /\b(eta|arrival|expected (?:at|in|to reach)|arriving(?: at| in)?|will (?:arrive|reach)(?: at| in)?)\b/gi },
  { kind: 'arrived', re: /\b(arrived|arrd|reached|berthed|anchored|alongside|along ?side)\b/gi },
  { kind: 'at', re: /\b(operations? (?:at|in)|is at|now at|at anchorage)\b/gi },
];

/** Any movement word at all: a post without one says nothing about a ship moving and is skipped at once. */
const ANY_VERB = new RegExp(VERBS.map((v) => v.re.source).join('|'), 'i');

const FILLER = /^(?:\s|from|frm|de|at|to|in|for|the|port|island|of|:|-|\*|,)+/i;

function portAfter(text: string): { port: string; rest: string } | null {
  const rest = text.replace(FILLER, '');
  const m = rest.match(/^([A-Za-z]+)/);
  if (!m) return null;
  const port = matchPort(m[1]);
  return port ? { port, rest: rest.slice(m[1].length) } : null;
}

/** "to Androth/KVT", "for Minicoy", "→ Agatti" after the port. */
function destinationAfter(text: string): string | null {
  // Straight after the port ("Beypore to Androth/KVT") or after the time ("ETD Agatti 1120 hrs to Kavaratti").
  const re = /(?:^|[^A-Za-z])(?:to|for|->|→|towards)\s+([A-Za-z]+)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const port = matchPort(m[1]);
    if (port) return port;
  }
  return null;
}

/** Raise when the reading rules change, so saved results are read again. */
export const SHIP_PARSER_VERSION = 6;

/** Movement notices are short; a long PDF is read only this far. */
export const MAX_POST_CHARS = 6000;

export interface PostInput {
  id: string;
  text: string;
  postedAt: string;
  channel: string;
}

/** Splits a post into short pieces that each say one or two things. */
function clauses(text: string): string[] {
  return text
    .replace(/\*+/g, ' ')
    .split(/\n+|(?<=[A-Za-z]{3}|\d|\))(?<!\b(?:MSV|HSC|LCT))\.\s+|;|&| and (?=eta|etd|arriv|depart|reach|sail)/i)
    .map((c) => c.trim())
    .filter((c) => c.length > 2);
}

/** Ship movements a post states, read by rule. */
export function readShipEvents(post: PostInput, known: string[] = []): ShipEvent[] {
  const text = post.text.slice(0, MAX_POST_CHARS);
  if (!ANY_VERB.test(text)) return [];
  const posted = new Date(post.postedAt);
  const events: ShipEvent[] = [];
  let lastShip: ShipMention | null = null;

  for (const clause of clauses(text)) {
    // Every verb in the clause, in order.
    const hits: { kind: ShipEventKind; index: number; end: number }[] = [];
    for (const v of VERBS) {
      v.re.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = v.re.exec(clause))) {
        if (hits.some((h) => m!.index >= h.index && m!.index < h.end)) continue;
        hits.push({ kind: v.kind, index: m.index, end: m.index + m[0].length });
      }
    }
    hits.sort((a, b) => a.index - b.index);
    // Names without a prefix are looked for only where a movement is stated, or on a short line
    // that may be a heading ("Cheriyapani" above "ETD Kochi 1000 hrs"). Long photo and PDF text
    // with no movement in it is not searched word by word.
    const ships = findShipMentions(clause, hits.length > 0 || clause.length <= 60 ? known : []);
    if (hits.length === 0) {
      if (ships.length) lastShip = ships[ships.length - 1];
      continue;
    }
    for (let i = 0; i < hits.length; i++) {
      const h = hits[i];
      const after = clause.slice(h.end, i + 1 < hits.length ? hits[i + 1].index : undefined);
      const found = portAfter(after);
      if (!found) continue;
      const ship = [...ships].reverse().find((s) => s.index < h.index) ?? ships[0] ?? lastShip;
      if (!ship) continue;
      const toPort = h.kind === 'departed' || h.kind === 'etd' ? destinationAfter(found.rest) : null;
      const time = parseShipTime(found.rest, posted);
      // A clock time with no day is on the day nearest the post: "departed 2330 hrs" posted at 00:20
      // was last night, "ETA 0600 hrs" posted at 22:00 is tomorrow morning.
      if (time && time.timeKnown && !time.dayGiven) {
        const gap = time.at.getTime() - posted.getTime();
        const done = h.kind === 'departed' || h.kind === 'arrived' || h.kind === 'at';
        if (done && gap > 12 * 3600e3) time.at = new Date(time.at.getTime() - 864e5);
        if (!done && gap < -12 * 3600e3) time.at = new Date(time.at.getTime() + 864e5);
      }
      events.push({
        shipKey: ship.key,
        shipName: ship.name,
        kind: h.kind,
        port: found.port,
        toPort: toPort && toPort !== found.port ? toPort : null,
        at: time ? time.at.toISOString() : null,
        timeKnown: time?.timeKnown ?? false,
        messageId: post.id,
        postedAt: post.postedAt,
        channel: post.channel,
        snippet: clause.slice(0, 200),
        source: 'rule',
      });
    }
    if (ships.length) lastShip = ships[ships.length - 1];
  }
  return events;
}

// ---------------------------------------------------------------- one ship, many spellings

/** Groups spellings that are clearly the same ship ("THILAKKAM", "THILAAKKKAM"). Maps each key to the group's key. */
export function groupShipKeys(keys: string[], seeds: string[] = []): Map<string, string> {
  const counts = new Map<string, number>();
  for (const k of keys) counts.set(k, (counts.get(k) ?? 0) + 1);
  // The ships we know come first, so a misspelling joins the right spelling, not the commoner one.
  const seedList = seeds.filter((k) => !counts.has(k));
  const ordered = [
    ...seeds.filter((k) => counts.has(k)).sort(),
    ...[...counts.keys()].filter((k) => !seeds.includes(k)).sort((a, b) => (counts.get(b)! - counts.get(a)!) || b.length - a.length),
  ];
  const leader = new Map<string, string>();
  const roster: string[] = [...seedList];
  const compact = (k: string) => k.replace(/ /g, '');
  const sameShip = (k: string, l: string) => {
    const a = compact(k);
    const b = compact(l);
    const n = Math.min(a.length, b.length);
    return editDistance(a, b) <= spellingTolerance(n);
  };
  for (const k of ordered) {
    const same = roster.find((l) => sameShip(k, l));
    leader.set(k, same ?? k);
    if (!same) roster.push(k);
  }
  // "LAKSHADWEEP SEA REVISED" is "LAKSHADWEEP SEA": a name that is another name with words added
  // joins the shorter one, when that one is a known ship or is mentioned at least as often.
  const total = new Map<string, number>();
  for (const [k, l] of leader) total.set(l, (total.get(l) ?? 0) + counts.get(k)!);
  const leaders = [...total.keys()];
  const seedSet = new Set(seeds);
  const fold = new Map<string, string>();
  for (const long of leaders) {
    let best: string | null = null;
    for (const short of leaders) {
      if (short === long || !long.startsWith(short + ' ')) continue;
      const ok = seedSet.has(short) || total.get(short)! >= total.get(long)!;
      // Never fold into a word that begins several known ships ("SAGAR" of Sagar Samraj and Sagar Yuvaraj).
      const shared = seeds.filter((sd) => sd.startsWith(short + ' ')).length > 1;
      if (ok && !shared && (!best || short.length > best.length)) best = short;
    }
    if (best) fold.set(long, best);
  }
  for (const [k, l] of leader) {
    let to = l;
    for (let guard = 0; fold.has(to) && guard < 5; guard++) to = fold.get(to)!;
    leader.set(k, to);
  }
  return leader;
}

/** Same ship, same kind, same port, within 90 minutes: one movement reported twice. */
export function dedupeEvents(events: ShipEvent[]): ShipEvent[] {
  const sorted = [...events].sort((a, b) => a.postedAt.localeCompare(b.postedAt));
  const out: ShipEvent[] = [];
  for (const e of sorted) {
    const t = e.at ? Date.parse(e.at) : null;
    const dup = out.find((o) => {
      if (o.shipKey !== e.shipKey || o.kind !== e.kind || o.port !== e.port) return false;
      if (t === null || o.at === null) return o.messageId === e.messageId;
      return Math.abs(Date.parse(o.at) - t) <= 90 * 60 * 1000;
    });
    if (dup) {
      // A later report with a clock time beats an earlier one with only a day.
      if (!dup.timeKnown && e.timeKnown) Object.assign(dup, { at: e.at, timeKnown: true });
      if (!dup.toPort && e.toPort) dup.toPort = e.toPort;
      continue;
    }
    out.push({ ...e });
  }
  return out;
}

// ---------------------------------------------------------------- where it is now

export type ShipState = 'at-sea' | 'in-port' | 'expected' | 'no-recent';

export interface ShipStatus {
  state: ShipState;
  /** In port: where. At sea: where it left. */
  port: string | null;
  /** At sea or expected: where it is heading. */
  to: string | null;
  /** When it left (at sea) or got in (in port). */
  since: string | null;
  /** When it is due at `to`. */
  eta: string | null;
  /** 0–1 along the way, when both ends have times. */
  progress: number | null;
  /** True when "in port" comes from an ETA that has passed, not a report that it arrived. */
  assumed: boolean;
  next: ShipEvent | null;
  lastReport: string | null;
}

const when = (e: ShipEvent) => e.at ?? e.postedAt;

/** Where a ship is, from its movements. "now" is the phone's clock. */
export function shipStatus(events: ShipEvent[], now: Date, staleDays = 10): ShipStatus {
  const t = now.getTime();
  const sorted = [...events].sort((a, b) => when(a).localeCompare(when(b)));
  const lastReport = events.length ? events.map((e) => e.postedAt).sort().slice(-1)[0] : null;
  const future = sorted.filter((e) => (e.kind === 'eta' || e.kind === 'etd') && e.at && Date.parse(e.at) > t);
  const next = future[0] ?? null;
  const past = sorted.filter((e) => Date.parse(when(e)) <= t);
  const base: ShipStatus = { state: 'no-recent', port: null, to: null, since: null, eta: null, progress: null, assumed: false, next, lastReport };

  const last = past[past.length - 1];
  if (!last) {
    if (next) return { ...base, state: 'expected', to: next.kind === 'eta' ? next.port : next.toPort ?? null, port: next.kind === 'etd' ? next.port : null, eta: next.kind === 'eta' ? next.at : null };
    return base;
  }
  if (t - Date.parse(when(last)) > staleDays * 864e5 && !next) return base;

  if (last.kind === 'departed' || (last.kind === 'etd' && last.at)) {
    // Heading: the destination the post named, or the next ETA after leaving.
    const etaEvent = sorted.find((e) => e.kind === 'eta' && Date.parse(when(e)) >= Date.parse(when(last)) && (!last.toPort || e.port === last.toPort));
    const to = last.toPort ?? etaEvent?.port ?? null;
    const eta = etaEvent?.at ?? null;
    if (eta && Date.parse(eta) <= t) {
      return { ...base, state: 'in-port', port: etaEvent!.port, since: eta, assumed: true };
    }
    let progress: number | null = null;
    if (eta && last.at) {
      const span = Date.parse(eta) - Date.parse(last.at);
      if (span > 0) progress = Math.min(1, Math.max(0, (t - Date.parse(last.at)) / span));
    }
    return { ...base, state: 'at-sea', port: last.port, to, since: last.at ?? last.postedAt, eta, progress };
  }
  if (last.kind === 'eta') return { ...base, state: 'in-port', port: last.port, since: last.at, assumed: true };
  return { ...base, state: 'in-port', port: last.port, since: last.at ?? last.postedAt };
}

export type ShipCategory = 'ship' | 'vessel' | 'msv' | 'other';

/** The groups the ship list is shown in, in order. */
export const SHIP_CATEGORIES: { key: ShipCategory; label: string; hint: string }[] = [
  { key: 'ship', label: 'Ships', hint: 'MV' },
  { key: 'vessel', label: 'Vessels', hint: 'HSC' },
  { key: 'msv', label: 'MSV', hint: 'Sailing vessels' },
  { key: 'other', label: 'Others', hint: 'Tankers, barges, the rest' },
];

/** Which group a ship belongs to, from the prefix in its name. */
export function shipCategory(name: string): ShipCategory {
  const prefix = name.split(' ')[0].toUpperCase();
  if (prefix === 'MV') return 'ship';
  if (prefix === 'HSC') return 'vessel';
  if (prefix === 'MSV') return 'msv';
  return 'other';
}

export interface ShipSummary {
  key: string;
  name: string;
  status: ShipStatus;
  reports: number;
}

/** Every ship that has been reported, most recently reported first. */
export function summariseShips(events: ShipEvent[], now: Date): ShipSummary[] {
  const byShip = new Map<string, ShipEvent[]>();
  for (const e of events) byShip.set(e.shipKey, [...(byShip.get(e.shipKey) ?? []), e]);
  const out: ShipSummary[] = [];
  for (const [key, list] of byShip) {
    const names = new Map<string, number>();
    for (const e of list) names.set(e.shipName, (names.get(e.shipName) ?? 0) + 1);
    // The most used spelling, preferring one with its prefix.
    const name = [...names.entries()].sort((a, b) => (Number(/^(MV|MT|MSV|HSC|LCT) /.test(b[0])) - Number(/^(MV|MT|MSV|HSC|LCT) /.test(a[0]))) || b[1] - a[1])[0][0];
    const seed = [...KNOWN_SHIPS, ...FLEET_SHIPS].find((n) => dropPrefix(n) === key);
    out.push({ key, name: seed ?? (/^(MV|MT|MSV|HSC|LCT) /.test(name) ? name : name), status: shipStatus(list, now), reports: new Set(list.map((e) => e.messageId)).size });
  }
  return out.sort((a, b) => (b.status.lastReport ?? '').localeCompare(a.status.lastReport ?? ''));
}


/** Joins spellings of the same ship and drops repeats. */
export function finishShipEvents(all: ShipEvent[]): ShipEvent[] {
  const leader = groupShipKeys(all.map((e) => e.shipKey), fleetShipKeys());
  return dedupeEvents(all.map((e) => ({ ...e, shipKey: leader.get(e.shipKey) ?? e.shipKey })));
}

/** Reads every post, joins spellings of the same ship, drops repeats. */
export function buildShipEvents(posts: PostInput[], extra: ShipEvent[] = []): ShipEvent[] {
  // First pass finds names written with a prefix; the second also catches them written without.
  const seeds = seedShipKeys();
  const first = posts.flatMap((p) => readShipEvents(p, seeds));
  const seen = new Map<string, number>();
  for (const e of first) seen.set(e.shipKey, (seen.get(e.shipKey) ?? 0) + 1);
  const known = [...new Set([...seeds, ...[...seen].filter(([k, n]) => n >= 5 && k.length >= 5).map(([k]) => k)])];
  return finishShipEvents([...posts.flatMap((p) => readShipEvents(p, known)), ...extra]);
}

// ---------------------------------------------------------------- the user's corrections

/** A correction the user made: "this is the same ship as that one", or "this is not a ship". */
export interface ShipOverride {
  /** The ship key it applies to. */
  key: string;
  kind: 'merge' | 'hide';
  /** merge: the ship it really is. */
  target?: string | null;
  targetName?: string | null;
  /** The name as it was shown when the user made the correction, for the "hidden ships" list. */
  name?: string | null;
}

const compactKey = (k: string) => k.replace(/\s+/g, '');

/**
 * Applies the user's corrections to finished events. A correction is found by its key, or by the
 * key without spaces so that "SAGAR SAMRAJ" and "SAGARSAMRAJ" are the same ship. Merges are followed
 * a few steps ("A is B", "B is C"); a ship merged into a hidden one is hidden too.
 */
export function applyShipOverrides(events: ShipEvent[], overrides: ShipOverride[]): ShipEvent[] {
  if (overrides.length === 0) return events;
  const merges = new Map<string, ShipOverride>();
  const hidden = new Set<string>();
  for (const o of overrides) {
    if (o.kind === 'hide') hidden.add(compactKey(o.key));
    else if (o.target) merges.set(compactKey(o.key), o);
  }
  const resolve = (key: string, name: string): { key: string; name: string } => {
    let cur = { key, name };
    for (let hop = 0; hop < 4; hop++) {
      const m = merges.get(compactKey(cur.key));
      if (!m || !m.target || compactKey(m.target) === compactKey(cur.key)) break;
      cur = { key: m.target, name: m.targetName ?? cur.name };
    }
    return cur;
  };
  const out: ShipEvent[] = [];
  for (const e of events) {
    const r = resolve(e.shipKey, e.shipName);
    if (hidden.has(compactKey(r.key)) || hidden.has(compactKey(e.shipKey))) continue;
    out.push(r.key === e.shipKey ? e : { ...e, shipKey: r.key, shipName: r.name });
  }
  return merges.size ? dedupeEvents(out) : out;
}

/** "MT Thilaakkkam", "Kochi → Minicoy", and the like, for a short line under a ship's name. */
export function statusLine(s: ShipStatus): string {
  switch (s.state) {
    case 'at-sea':
      return s.to ? `At sea · ${s.port} → ${s.to}` : `At sea · left ${s.port}`;
    case 'in-port':
      return s.assumed ? `Probably at ${s.port}` : `At ${s.port}`;
    case 'expected':
      return s.to ? `Expected at ${s.to}` : s.port ? `Due to leave ${s.port}` : 'Expected';
    default:
      return 'No recent reports';
  }
}

/** "in 3h 20m", "in 2 days", "5m ago". */
export function relativeTime(iso: string, now: Date): string {
  const diff = Date.parse(iso) - now.getTime();
  const abs = Math.abs(diff);
  const mins = Math.round(abs / 60000);
  let text: string;
  if (mins < 1) text = 'now';
  else if (mins < 60) text = `${mins}m`;
  else if (mins < 48 * 60) text = `${Math.floor(mins / 60)}h${mins % 60 ? ` ${mins % 60}m` : ''}`;
  else text = `${Math.round(mins / 1440)} days`;
  if (text === 'now') return 'now';
  return diff > 0 ? `in ${text}` : `${text} ago`;
}

export { pad as padTwo };
