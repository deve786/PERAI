import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { getSetting, listRecurring, setSetting } from './db';
import { BILL_REMINDERS_KEY, billReminderText, billReminderTimes, upcomingDueDates } from './billReminderLogic';
import { todayStr } from './dates';

/** The notification's `kind`; tapping it opens the recurring bills. */
export const BILL_NOTIFICATION = 'bill-due';

const CHANNEL_ID = 'bill-reminders';
/** Android caps pending alarms, and the other reminders share them. */
const AHEAD_TOTAL = 120;

export async function billRemindersOn(): Promise<boolean> {
  return (await getSetting(BILL_REMINDERS_KEY, 'on')) !== 'off';
}

export async function setBillReminders(on: boolean): Promise<void> {
  await setSetting(BILL_REMINDERS_KEY, on ? 'on' : 'off');
}

/**
 * Reminders for every recurring bill: 10, 5, 3, 2 and 1 days before each due date and on the
 * day. Called from src/reminders.ts, which cancels every scheduled notification and rebuilds
 * them from the data on each sync, so changing a bill's day, schedule or amount, or deleting
 * it, is picked up on its own. A monthly bill is scheduled for its next three due dates, a
 * 6-monthly or yearly one for its next two, so reminders keep coming if the app is not opened
 * for a while.
 */
export async function scheduleBillReminders(): Promise<void> {
  if (!(await billRemindersOn())) return;
  const bills = await listRecurring();
  if (bills.length === 0) return;

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Bill reminders',
      importance: Notifications.AndroidImportance.HIGH,
      lightColor: '#2F5D45',
    }).catch(() => {});
  }

  const symbol = await getSetting('symbol', '₹');
  const now = new Date();
  const today = todayStr();
  let left = AHEAD_TOTAL;

  for (const bill of bills) {
    const every = bill.every_months ?? 1;
    const dates = upcomingDueDates({ day: bill.day, today, every, anchorYm: bill.anchor_ym, count: every >= 6 ? 2 : 3 });
    const name = bill.note?.trim() || bill.cat_name || 'A bill';
    for (const due of dates) {
      for (const { at, daysBefore } of billReminderTimes(due, now)) {
        if (left-- <= 0) return;
        const text = billReminderText({ name, amount: bill.amount, symbol, daysBefore, dueDate: due });
        await Notifications.scheduleNotificationAsync({
          identifier: `bill-${bill.id}-${due}-${daysBefore}`,
          content: { title: text.title, body: text.body, data: { kind: BILL_NOTIFICATION, billId: bill.id } },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: CHANNEL_ID },
        });
      }
    }
  }
}
