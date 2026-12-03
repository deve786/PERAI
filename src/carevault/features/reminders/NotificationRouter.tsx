import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';

import { useAppStore } from '@cv/store/app';

/**
 * Opens the visit when a reminder is tapped. If the app is still locked the visit id is parked
 * and opened right after unlock, so the lock screen can never be bypassed.
 */
export function NotificationRouter() {
  const router = useRouter();
  const response = Notifications.useLastNotificationResponse();
  const handled = useRef<string | null>(null);
  const pending = useAppStore((s) => s.pendingVisitId);
  const setPending = useAppStore((s) => s.setPendingVisitId);
  const locked = useAppStore((s) => s.locked);
  const onboardingDone = useAppStore((s) => s.onboardingDone);

  useEffect(() => {
    if (!response) return;
    const key = `${response.notification.request.identifier}:${response.notification.date}`;
    if (handled.current === key) return;
    handled.current = key;
    const visitId = response.notification.request.content.data?.visitId;
    if (typeof visitId === 'string') setPending(visitId);
  }, [response, setPending]);

  useEffect(() => {
    if (pending && onboardingDone && !locked) {
      setPending(null);
      router.push(`/carevault/visit/${pending}`);
    }
  }, [pending, locked, onboardingDone, router, setPending]);

  return null;
}
