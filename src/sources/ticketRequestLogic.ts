/**
 * Ticket requests: people who asked you to book tickets for them. Pure rules (no database), so
 * they can be tested: ordering, labels, searching, and the plain-text list to read out when booking.
 */

export type RequestStatus = 'pending' | 'booked' | 'cancelled';

export interface TicketRequestData {
  id: string;
  person: string;
  phone: string | null;
  /** yyyy-MM-dd, or null when they have not said which day. */
  travelDate: string | null;
  from: string | null;
  to: string | null;
  seats: number;
  ship: string | null;
  /** When booking opens for this trip: yyyy-MM-dd and an optional "HH:mm". */
  releaseDate: string | null;
  releaseTime: string | null;
  note: string | null;
  status: RequestStatus;
  createdAt: string;
}

export const STATUS_LABEL: Record<RequestStatus, string> = {
  pending: 'To book',
  booked: 'Booked',
  cancelled: 'Cancelled',
};

/** Tapping the status moves it along: to book, booked, then back. Cancelled is chosen on purpose. */
export function nextStatus(s: RequestStatus): RequestStatus {
  return s === 'pending' ? 'booked' : 'pending';
}

/** "16:15" → "4:15 pm". */
export function clockLabel(hhmm: string): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  if (!m) return hhmm;
  const h = Number(m[1]);
  const suffix = h >= 12 ? 'pm' : 'am';
  return `${h % 12 === 0 ? 12 : h % 12}:${m[2]} ${suffix}`;
}

/** "Booking opens 13 Dec · 4:15 pm", or '' when the release day is not known. */
export function releaseLabel(
  r: Pick<TicketRequestData, 'releaseDate' | 'releaseTime'>,
  prettyDate: (d: string) => string
): string {
  if (!r.releaseDate) return '';
  return `Booking opens ${prettyDate(r.releaseDate)}${r.releaseTime ? ` · ${clockLabel(r.releaseTime)}` : ''}`;
}

/** Still to book and booking opens today or tomorrow: the one to watch for. */
export function releaseSoon(
  r: Pick<TicketRequestData, 'status' | 'releaseDate'>,
  today: string,
  tomorrow: string
): boolean {
  return r.status === 'pending' && !!r.releaseDate && (r.releaseDate === today || r.releaseDate === tomorrow);
}

export function routeLabel(from: string | null, to: string | null): string {
  const f = from?.trim();
  const t = to?.trim();
  if (f && t) return `${f} → ${t}`;
  if (f) return `From ${f}`;
  if (t) return `To ${t}`;
  return '';
}

const RANK: Record<RequestStatus, number> = { pending: 0, booked: 1, cancelled: 2 };

/** To book first (soonest day first, no day last, earliest asker first), then booked, then cancelled. */
export function sortRequests(list: TicketRequestData[]): TicketRequestData[] {
  return [...list].sort((a, b) => {
    if (RANK[a.status] !== RANK[b.status]) return RANK[a.status] - RANK[b.status];
    if (a.travelDate !== b.travelDate) {
      if (!a.travelDate) return 1;
      if (!b.travelDate) return -1;
      return a.travelDate < b.travelDate ? -1 : 1;
    }
    // Same day: whoever asked first stays first.
    return a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0;
  });
}

/** Still to book, but the day has already gone. */
export const isOverdue = (r: Pick<TicketRequestData, 'status' | 'travelDate'>, today: string): boolean =>
  r.status === 'pending' && !!r.travelDate && r.travelDate < today;

export function matchesQuery(r: TicketRequestData, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [r.person, r.phone, r.from, r.to, r.ship, r.note, r.travelDate]
    .filter(Boolean)
    .some((x) => String(x).toLowerCase().includes(q));
}

export const totalSeats = (list: Pick<TicketRequestData, 'seats'>[]): number =>
  list.reduce((n, r) => n + Math.max(1, r.seats), 0);

/**
 * The list to read out when booking: one line per day and route, with who is on it.
 * Only requests still to book are included.
 */
export function summaryText(list: TicketRequestData[], prettyDate: (d: string) => string): string {
  const open = sortRequests(list.filter((r) => r.status === 'pending'));
  if (open.length === 0) return '';
  const groups = new Map<string, TicketRequestData[]>();
  for (const r of open) {
    const key = `${r.travelDate ?? ''}|${routeLabel(r.from, r.to)}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  const lines = [...groups.entries()].map(([key, rows]) => {
    const [date, route] = key.split('|');
    const head = [date ? prettyDate(date) : 'No day yet', route].filter(Boolean).join(' · ');
    const opens = rows.find((r) => r.releaseDate);
    const who = rows.map((r) => (r.seats > 1 ? `${r.person} (${r.seats})` : r.person)).join(', ');
    return `${head}${opens ? ` (${releaseLabel(opens, prettyDate).replace(/^B/, 'b')})` : ''}: ${who}`;
  });
  return `Tickets to book (${totalSeats(open)}):\n${lines.join('\n')}`;
}

/** Cleans what was typed: spaces trimmed, empty becomes null, seats at least 1. */
export function cleanRequest(input: {
  person: string;
  phone: string;
  from: string;
  to: string;
  ship: string;
  note: string;
  seats: number;
}): Pick<TicketRequestData, 'person' | 'phone' | 'from' | 'to' | 'ship' | 'note' | 'seats'> {
  const orNull = (s: string) => (s.trim() ? s.trim().replace(/\s+/g, ' ') : null);
  return {
    person: input.person.trim().replace(/\s+/g, ' '),
    phone: orNull(input.phone),
    from: orNull(input.from),
    to: orNull(input.to),
    ship: orNull(input.ship),
    note: input.note.trim() || null,
    seats: Math.min(50, Math.max(1, Math.round(input.seats) || 1)),
  };
}

// ------------------------------------------------------------ release alerts

export interface ReminderPlan {
  id: string;
  at: Date;
  title: string;
  body: string;
}

/** How long before booking opens to ring, when the hour is known. */
export const RELEASE_LEADS: { minutes: number; label: string }[] = [
  { minutes: 24 * 60, label: 'in 1 day' },
  { minutes: 60, label: 'in 1 hour' },
  { minutes: 30, label: 'in 30 minutes' },
];

/** With no hour given, ring at this hour the day before and on the day. */
export const NO_TIME_HOUR = 9;

const at = (date: string, hour: number, minute: number, dayOffset = 0): Date => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d + dayOffset, hour, minute, 0, 0);
};

/**
 * The alerts to schedule: for each day and time that booking opens (people booking on the same
 * ship at the same time share one alert), 1 day, 1 hour and 30 minutes before. A release with
 * only a day rings at 9 am the day before and at 9 am on the day. Only what is still ahead,
 * and only for requests still to book.
 */
export function planRequestReminders(
  list: TicketRequestData[],
  now: Date,
  prettyDate: (d: string) => string
): ReminderPlan[] {
  const groups = new Map<string, TicketRequestData[]>();
  for (const r of list) {
    if (r.status !== 'pending' || !r.releaseDate) continue;
    const key = `${r.releaseDate}|${r.releaseTime ?? ''}|${(r.ship ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }

  const plans: ReminderPlan[] = [];
  for (const [key, rows] of groups) {
    const first = rows[0];
    const releaseDate = first.releaseDate as string;
    const who = rows.map((r) => (r.seats > 1 ? `${r.person} (${r.seats})` : r.person)).join(', ');
    const details = [...new Set(rows.flatMap((r) => [routeLabel(r.from, r.to), r.travelDate ? prettyDate(r.travelDate) : '']).filter(Boolean))];
    const body = `To book for ${who}${details.length ? ` · ${details.join(', ')}` : ''}`.slice(0, 240);
    const ship = first.ship ? ` · ${first.ship}` : '';

    const times: { when: Date; label: string; tag: string }[] = [];
    if (first.releaseTime) {
      const [h, m] = first.releaseTime.split(':').map(Number);
      const opens = at(releaseDate, h, m);
      for (const lead of RELEASE_LEADS) {
        times.push({ when: new Date(opens.getTime() - lead.minutes * 60_000), label: lead.label, tag: String(lead.minutes) });
      }
    } else {
      times.push({ when: at(releaseDate, NO_TIME_HOUR, 0, -1), label: 'tomorrow', tag: 'eve' });
      times.push({ when: at(releaseDate, NO_TIME_HOUR, 0), label: 'today', tag: 'day' });
    }
    for (const t of times) {
      if (t.when.getTime() <= now.getTime() + 5_000) continue;
      plans.push({
        id: `ticket-req-${key.replace(/\|/g, '-')}-${t.tag}`,
        at: t.when,
        title: `Booking opens ${t.label}${ship}`,
        body,
      });
    }
  }
  return plans.sort((a, b) => a.at.getTime() - b.at.getTime());
}
