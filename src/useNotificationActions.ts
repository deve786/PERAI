import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { completeMemory } from './complete';
import { getMemory, updateMemory } from './db/queries';
import { logOk } from './log';
import { REFUND_NOTIFICATION } from './expense/refundReminders';
import { BILL_NOTIFICATION } from './expense/billReminders';
import { KEYWORD_NOTIFICATION } from './sources/telegramKeywords';
import { TICKET_NOTIFICATION } from './sources/ticketWatch';
import { TICKET_REQUEST_NOTIFICATION } from './sources/ticketRequests';
import { ACTION_DONE, ACTION_TOMORROW } from './reminders';

/** The weekly review reminder carries this instead of an entry id. */
export const REVIEW_NOTIFICATION = 'weekly-review';

/**
 * Answers the buttons on a reminder, so one can be dealt with from the lock
 * screen without opening the app.
 *
 * Done closes the entry — or moves a repeating one to its next turn, the same
 * rule as everywhere else. Tomorrow moves it on a day, which reschedules its
 * reminder, because the sync in src/reminders.ts rebuilds alarms from the
 * record after every write.
 */
export function useNotificationActions(ready: boolean) {
  const router = useRouter();

  useEffect(() => {
    if (!ready || Platform.OS === 'web') return;

    const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
      void (async () => {
        const data = response.notification.request.content.data as {
          memoryId?: string;
          expenseId?: string;
          kind?: string;
          hitId?: string | null;
          source?: string;
          channel?: string;
          messageId?: number;
        };

        // A recurring bill or premium is coming up: open the bills.
        if (data?.kind === BILL_NOTIFICATION) {
          router.push('/expense/recurring');
          return;
        }

        // A cancelled ticket's refund is due: open it to enter the amount.
        if (data?.kind === REFUND_NOTIFICATION && data.expenseId) {
          router.push({ pathname: '/expense/expense', params: { id: data.expenseId, mode: 'edit' } });
          return;
        }

        // Tickets were released for a ship you are waiting for.
        if (data?.kind === TICKET_NOTIFICATION) {
          router.push('/ticket-alerts' as never);
          return;
        }

        // Booking is about to open for someone you are booking for.
        if (data?.kind === TICKET_REQUEST_NOTIFICATION) {
          router.push('/ticket-requests' as never);
          return;
        }

        // A Telegram post matched one of your keywords.
        // A Telegram post matched one of your keywords: open that post, or
        // the list when the alert covered several.
        if (data?.kind === KEYWORD_NOTIFICATION) {
          // From the server: the post is found (and fetched if need be) by channel and number.
          if (data.source === 'server' && data.channel && data.messageId) {
            router.push(`/telegram-alert/post:${data.channel}:${data.messageId}` as never);
          } else if (data.hitId) router.push(`/telegram-alert/${data.hitId}` as never);
          else router.push('/telegram-alerts' as never);
          return;
        }

        if (data?.kind === REVIEW_NOTIFICATION) {
          router.push('/review');
          return;
        }

        const id = data?.memoryId;
        if (!id) return;

        const memory = await getMemory(id);
        if (!memory) return;

        if (response.actionIdentifier === ACTION_DONE) {
          await completeMemory(memory);
          return;
        }
        if (response.actionIdentifier === ACTION_TOMORROW) {
          const when = new Date(memory.eventDate);
          when.setDate(when.getDate() + 1);
          await updateMemory(id, { eventDate: when.toISOString() });
          logOk('Pushed to tomorrow from the notification', memory.title);
          return;
        }

        // The notification itself was tapped: open the entry.
        router.push(`/entry/${id}`);
      })();
    });

    return () => subscription.remove();
  }, [ready, router]);
}
