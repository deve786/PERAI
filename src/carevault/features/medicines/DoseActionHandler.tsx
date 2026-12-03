import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { useDb } from '@cv/db/DbProvider';
import { useAppStore } from '@cv/store/app';

import { ensureUpcomingPreps } from '../prep/queries';
import { reconcileVitalReminders } from '../vitals/reminders';

import {
  handleDoseAction,
  rescheduleDoseNotifications,
  type DoseAction,
} from './doseNotifications';

const ACTIONS: Record<string, DoseAction> = { taken: 'taken', skip: 'skip', snooze: 'snooze' };

/**
 * Mount once. (1) Applies Taken / Skip / Snooze pressed on a dose notification — including one
 * pressed while the app was closed, which is delivered on the next start. (2) Tops up the rolling
 * 3-day schedule on start, when the app returns to the foreground and when the lock opens.
 */
export function DoseActionHandler() {
  const db = useDb();
  const router = useRouter();
  const unlocked = useAppStore((s) => s.onboardingDone && !s.locked && !s.needsPin);
  const dataVersion = useAppStore((s) => s.dataVersion);
  const response = Notifications.useLastNotificationResponse();
  const handled = useRef<string | null>(null);

  useEffect(() => {
    if (!response) return;
    const data = response.notification.request.content.data;
    if (data?.kind === 'prep' && typeof data.visitId === 'string') {
      if (unlocked) router.push({ pathname: '/carevault/prep/[visitId]', params: { visitId: data.visitId } });
      return;
    }
    if (data?.kind === 'vital' && typeof data.type === 'string') {
      if (unlocked) router.push({ pathname: '/carevault/vitals/[type]', params: { type: data.type } });
      return;
    }
    if (data?.kind !== 'dose' && data?.kind !== 'refill') return;
    const key = `${response.notification.request.identifier}:${response.actionIdentifier}:${response.notification.date}`;
    if (handled.current === key) return;
    handled.current = key;

    const action = ACTIONS[response.actionIdentifier];
    void (async () => {
      if (action && data.kind === 'dose') {
        await handleDoseAction(db, action, data);
        await rescheduleDoseNotifications(db);
      } else if (unlocked) {
        router.push('/carevault/(tabs)/medicines');
      }
    })();
  }, [response, db, unlocked, router]);

  useEffect(() => {
    if (!unlocked) return;
    void rescheduleDoseNotifications(db);
    void ensureUpcomingPreps(db).catch(() => undefined);
    void reconcileVitalReminders(db).catch(() => undefined);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void rescheduleDoseNotifications(db);
    });
    return () => sub.remove();
  }, [db, unlocked, dataVersion]);

  return null;
}
