import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

export const CHANNEL_ID = 'followups';

/** Show reminders as banners even while the app is open. Call once at startup. */
export function configureNotificationHandler(): void {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

export async function ensureReminderChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: 'Follow-up reminders',
    importance: AndroidImportance.HIGH,
    lightColor: '#3E7A5A',
  });
}

export async function canScheduleNotifications(): Promise<boolean> {
  try {
    return (await Notifications.getPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

/** Schedules one local notification at an exact time; returns its identifier. */
export async function scheduleLocal(
  at: Date,
  title: string,
  body: string,
  data: Record<string, string>,
): Promise<string> {
  await ensureReminderChannel();
  return Notifications.scheduleNotificationAsync({
    content: { title, body, data },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: at,
      channelId: CHANNEL_ID,
    },
  });
}

export async function cancelScheduled(ids: string[]): Promise<void> {
  await Promise.all(
    ids.map((id) => Notifications.cancelScheduledNotificationAsync(id).catch(() => undefined)),
  );
}

export async function scheduledIds(): Promise<Set<string>> {
  const all = await Notifications.getAllScheduledNotificationsAsync();
  return new Set(all.map((n) => n.identifier));
}
