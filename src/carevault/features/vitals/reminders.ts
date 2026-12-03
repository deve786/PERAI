import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

import type { Db } from '@cv/db/client';

import { canScheduleNotifications } from '../reminders/notifications';
import { getSetting, setSetting } from '../settings/queries';

export const VITAL_REMINDER_TYPES = ['bp', 'sugar', 'weight'] as const;
export type VitalReminderType = (typeof VITAL_REMINDER_TYPES)[number];
const CHANNEL = 'vitals';
const TITLES: Record<VitalReminderType, string> = {
  bp: 'Time to check your blood pressure',
  sugar: 'Time to check your blood sugar',
  weight: 'Time to check your weight',
};
const key = (t: VitalReminderType) => `vital_reminder_${t}` as const;

/** Daily reminder at "HH:mm" (or off when time is empty). Idempotent. */
export async function setVitalReminder(
  db: Db,
  type: VitalReminderType,
  time: string,
): Promise<void> {
  await setSetting(db, key(type), time);
  await syncVitalReminder(type, time);
}

export async function getVitalReminder(db: Db, type: VitalReminderType): Promise<string> {
  return getSetting(db, key(type));
}

async function syncVitalReminder(type: VitalReminderType, time: string): Promise<void> {
  const id = `vital:${type}`;
  await Notifications.cancelScheduledNotificationAsync(id).catch(() => undefined);
  if (!time || !(await canScheduleNotifications())) return;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: 'Health check reminders',
      importance: AndroidImportance.DEFAULT,
    });
  }
  const [hour, minute] = time.split(':').map(Number);
  await Notifications.scheduleNotificationAsync({
    identifier: id,
    content: {
      title: TITLES[type],
      body: 'Tap to log the reading.',
      data: { kind: 'vital', type },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      hour,
      minute,
      channelId: CHANNEL,
    },
  });
}

/** Re-creates all vital reminders (after restore or reinstall). */
export async function reconcileVitalReminders(db: Db): Promise<void> {
  for (const t of VITAL_REMINDER_TYPES) await syncVitalReminder(t, await getVitalReminder(db, t));
}
