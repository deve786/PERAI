import { addDays } from './dates';
import { nextBillDate, ymLabel } from './autoLogic';

/** Days before a bill is due that a reminder goes off; 0 is the day itself. */
export const BILL_REMINDER_OFFSETS = [10, 5, 3, 2, 1, 0];

/** Reminders go off at this hour (24h, local time). */
export const BILL_REMINDER_HOUR = 9;

/** Setting key; anything but 'off' means reminders are on. */
export const BILL_REMINDERS_KEY = 'bill_reminders';

/** The next `count` dates a bill falls due, from today on. */
export function upcomingDueDates(o: {
  day: number;
  today: string;
  every?: number | null;
  anchorYm?: string | null;
  count: number;
}): string[] {
  const out: string[] = [];
  let from = o.today;
  for (let i = 0; i < o.count; i++) {
    const due = nextBillDate({ day: o.day, today: from, every: o.every, anchorYm: o.anchorYm });
    out.push(due);
    from = addDays(due, 1);
  }
  return out;
}

/**
 * When the reminders for one due date go off: 10, 5, 3, 2 and 1 days before and on the day, at 9
 * in the morning. Ones already in the past are left out, so a bill due in 4 days gets 3, 2, 1 and 0.
 */
export function billReminderTimes(dueDate: string, now: Date): { at: Date; daysBefore: number }[] {
  const out: { at: Date; daysBefore: number }[] = [];
  const earliest = now.getTime() + 60_000;
  for (const daysBefore of BILL_REMINDER_OFFSETS) {
    const [y, m, d] = addDays(dueDate, -daysBefore).split('-').map(Number);
    const at = new Date(y, m - 1, d, BILL_REMINDER_HOUR, 0, 0, 0);
    if (at.getTime() > earliest) out.push({ at, daysBefore });
  }
  return out;
}

/** "13 Jan" from "2027-01-13". */
function shortDay(date: string): string {
  return `${Number(date.slice(8, 10))} ${ymLabel(date.slice(0, 7)).split(' ')[0]}`;
}

/** The words on a bill reminder. */
export function billReminderText(o: {
  name: string;
  amount: number;
  symbol: string;
  daysBefore: number;
  dueDate: string;
}): { title: string; body: string } {
  const money = `${o.symbol}${o.amount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
  if (o.daysBefore === 0) return { title: `${o.name} is due today`, body: `${money} is due today. Tap to see your bills.` };
  if (o.daysBefore === 1) return { title: `${o.name} is due tomorrow`, body: `${money} is due tomorrow, ${shortDay(o.dueDate)}.` };
  return { title: `${o.name} is due in ${o.daysBefore} days`, body: `${money} is due on ${shortDay(o.dueDate)}.` };
}
