/** Saved ticket requests (who asked you to book, which day, from where to where). Stays on this phone. */
import { getSourcesDb, uuid } from './client';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { prettyDate } from '../expense/dates';
import { planRequestReminders, type RequestStatus, type TicketRequestData } from './ticketRequestLogic';

/** Notification data for a release alert; tapping one opens the Ticket requests screen. */
export const TICKET_REQUEST_NOTIFICATION = 'ticket-request-release';
const CHANNEL_ID = 'ticket-requests';
const ID_PREFIX = 'ticket-req-';

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS ticket_requests (
    id TEXT PRIMARY KEY NOT NULL,
    person TEXT NOT NULL,
    phone TEXT,
    travel_date TEXT,
    from_place TEXT,
    to_place TEXT,
    seats INTEGER NOT NULL DEFAULT 1,
    ship TEXT,
    note TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_ticket_requests_date ON ticket_requests (travel_date);
`;

let ready: Promise<void> | null = null;
async function db() {
  const d = await getSourcesDb();
  if (!ready) {
    ready = d
      .execAsync(SCHEMA)
      .then(async () => {
        // Requests saved before the release date existed have no such columns.
        const cols = await d.getAllAsync<{ name: string }>('PRAGMA table_info(ticket_requests)');
        if (!cols.some((c) => c.name === 'release_date')) {
          await d.execAsync('ALTER TABLE ticket_requests ADD COLUMN release_date TEXT');
          await d.execAsync('ALTER TABLE ticket_requests ADD COLUMN release_time TEXT');
        }
      })
      .catch((e) => {
        ready = null;
        throw e;
      });
  }
  await ready;
  return d;
}

interface Row {
  id: string;
  person: string;
  phone: string | null;
  travel_date: string | null;
  from_place: string | null;
  to_place: string | null;
  seats: number;
  ship: string | null;
  release_date: string | null;
  release_time: string | null;
  note: string | null;
  status: string;
  created_at: string;
}

const toRequest = (r: Row): TicketRequestData => ({
  id: r.id,
  person: r.person,
  phone: r.phone,
  travelDate: r.travel_date,
  from: r.from_place,
  to: r.to_place,
  seats: r.seats,
  ship: r.ship,
  releaseDate: r.release_date,
  releaseTime: r.release_time,
  note: r.note,
  status: r.status === 'booked' || r.status === 'cancelled' ? r.status : 'pending',
  createdAt: r.created_at,
});

export type RequestInput = Omit<TicketRequestData, 'id' | 'createdAt' | 'status'> & { status?: RequestStatus };

export async function listTicketRequests(): Promise<TicketRequestData[]> {
  const d = await db();
  return (await d.getAllAsync<Row>('SELECT * FROM ticket_requests ORDER BY created_at DESC')).map(toRequest);
}

export async function getTicketRequest(id: string): Promise<TicketRequestData | null> {
  const d = await db();
  const r = await d.getFirstAsync<Row>('SELECT * FROM ticket_requests WHERE id = ?', [id]);
  return r ? toRequest(r) : null;
}

export async function addTicketRequest(input: RequestInput): Promise<string> {
  const d = await db();
  const id = uuid();
  const now = new Date().toISOString();
  await d.runAsync(
    `INSERT INTO ticket_requests (id, person, phone, travel_date, from_place, to_place, seats, ship, release_date, release_time, note, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, input.person, input.phone, input.travelDate, input.from, input.to, input.seats, input.ship, input.releaseDate, input.releaseTime, input.note, input.status ?? 'pending', now, now]
  );
  void rescheduleTicketRequestReminders();
  return id;
}

export async function updateTicketRequest(id: string, input: RequestInput): Promise<void> {
  const d = await db();
  await d.runAsync(
    `UPDATE ticket_requests SET person = ?, phone = ?, travel_date = ?, from_place = ?, to_place = ?, seats = ?, ship = ?, release_date = ?, release_time = ?, note = ?,
       status = COALESCE(?, status), updated_at = ? WHERE id = ?`,
    [input.person, input.phone, input.travelDate, input.from, input.to, input.seats, input.ship, input.releaseDate, input.releaseTime, input.note, input.status ?? null, new Date().toISOString(), id]
  );
  void rescheduleTicketRequestReminders();
}

export async function setTicketRequestStatus(id: string, status: RequestStatus): Promise<void> {
  const d = await db();
  await d.runAsync('UPDATE ticket_requests SET status = ?, updated_at = ? WHERE id = ?', [status, new Date().toISOString(), id]);
  void rescheduleTicketRequestReminders();
}

export async function removeTicketRequest(id: string): Promise<void> {
  const d = await db();
  await d.runAsync('DELETE FROM ticket_requests WHERE id = ?', [id]);
  void rescheduleTicketRequestReminders();
}

/**
 * Puts the "booking opens" alerts in step with the saved requests: 1 day, 1 hour and 30 minutes
 * before. Safe to call any time; it clears its own earlier alerts first and schedules what is still
 * ahead. The memory reminders cancel every scheduled notification when they refresh, so they call this too.
 */
export async function rescheduleTicketRequestReminders(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    for (const n of scheduled) {
      if (n.identifier.startsWith(ID_PREFIX)) await Notifications.cancelScheduledNotificationAsync(n.identifier).catch(() => undefined);
    }
    const perms = await Notifications.getPermissionsAsync();
    if (!perms.granted) return;
    const plans = planRequestReminders(await listTicketRequests(), new Date(), prettyDate);
    if (plans.length === 0) return;
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
        name: 'Ticket request alerts',
        importance: Notifications.AndroidImportance.HIGH,
        enableVibrate: true,
      });
    }
    for (const p of plans) {
      await Notifications.scheduleNotificationAsync({
        identifier: p.id,
        content: { title: p.title, body: p.body, data: { kind: TICKET_REQUEST_NOTIFICATION } },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: p.at, channelId: CHANNEL_ID },
      }).catch(() => undefined);
    }
  } catch (err) {
    console.warn('[ticket-requests] Could not schedule the alerts:', err);
  }
}
