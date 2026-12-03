export type ReminderKind = 'eve' | 'day';

export interface ReminderPlanItem {
  kind: ReminderKind;
  at: Date;
}

/** The day-of reminder always fires at 7:00 AM. */
export const DAY_OF_HOUR = 7;

export function parseReminderTime(value: string): { hour: number; minute: number } {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value);
  const hour = m ? Number(m[1]) : 19;
  const minute = m ? Number(m[2]) : 0;
  return hour < 24 && minute < 60 ? { hour, minute } : { hour: 19, minute: 0 };
}

/**
 * Two local notifications per follow-up: the day before at the user's reminder time
 * (default 7:00 PM) and on the day at 7:00 AM. Times already in the past are dropped.
 */
export function planReminders(
  followUpIso: string,
  reminderTime: string,
  now: Date = new Date(),
): ReminderPlanItem[] {
  const [y, mo, d] = followUpIso.split('-').map(Number);
  if (!y || !mo || !d) return [];
  const { hour, minute } = parseReminderTime(reminderTime);
  const items: ReminderPlanItem[] = [
    { kind: 'eve', at: new Date(y, mo - 1, d - 1, hour, minute, 0) },
    { kind: 'day', at: new Date(y, mo - 1, d, DAY_OF_HOUR, 0, 0) },
  ];
  return items.filter((i) => i.at.getTime() > now.getTime());
}

export interface ReminderContext {
  doctorName?: string | null;
  hospitalName?: string | null;
  opNumber?: string | null;
}

const withDoctorPrefix = (name: string): string => (/^dr\b\.?/i.test(name) ? name : `Dr. ${name}`);

/** "Follow-up tomorrow: Dr. Anitha at Taluk Hospital. OP No: 48213" (missing parts are skipped). */
export function reminderBody(kind: ReminderKind, ctx: ReminderContext): string {
  const when = kind === 'eve' ? 'tomorrow' : 'today';
  const who = ctx.doctorName?.trim() ? withDoctorPrefix(ctx.doctorName.trim()) : '';
  const where = ctx.hospitalName?.trim() ?? '';
  let text = `Follow-up ${when}`;
  if (who || where) text += `: ${[who, where].filter(Boolean).join(' at ')}`;
  text += '.';
  if (ctx.opNumber?.trim()) text += ` OP No: ${ctx.opNumber.trim()}`;
  return text;
}

/** Notification ids saved on a visit are a JSON array; tolerate empty or corrupt values. */
export function parseNotificationIds(json: string | null | undefined): string[] {
  if (!json) return [];
  try {
    const parsed: unknown = JSON.parse(json);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * Reconcile check: a follow-up needs (re)scheduling when it should have reminders but some of
 * the stored notification ids are no longer scheduled (after reinstall / restore / data wipe).
 */
export function needsReschedule(
  storedIds: string[],
  scheduledIds: ReadonlySet<string>,
  expectedCount: number,
): boolean {
  if (expectedCount === 0)
    return storedIds.length > 0 && storedIds.some((id) => scheduledIds.has(id));
  return storedIds.length !== expectedCount || storedIds.some((id) => !scheduledIds.has(id));
}
