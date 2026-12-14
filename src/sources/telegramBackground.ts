/**
 * Checking Telegram while the app is closed.
 *
 * The in-app timer (telegramAutoSync.ts) only runs while the app is on
 * screen. This registers a background task with Android instead, which wakes
 * the app about every 15 minutes (Android's shortest), syncs the channels and
 * lets the keyword alerts fire.
 *
 * It needs two native modules that only a new APK contains. They are loaded
 * with require inside try/catch so the same JavaScript still runs on a phone
 * with the older APK — there it simply reports that background checking is
 * not available.
 */
import { initDatabase } from '@/db/client';
import { getSetting } from '@/db/queries';
import { getTelegramAutoSyncInterval } from '@/settings';
import { initSourcesDb } from './client';
import { BACKGROUND_MIN_MINUTES, backgroundMinutes } from './syncInterval';
import { processNewShipPosts } from './shipTracker';
import { checkTicketWebsites, hasActiveTicketWatches } from './ticketWatch';
import { setLightSync, syncAllActiveTelegramChannels } from './telegram';

export const TELEGRAM_BACKGROUND_TASK = 'perai-telegram-keyword-sync';

type TaskManagerModule = { defineTask: (name: string, fn: () => Promise<unknown>) => void };
type BackgroundTaskModule = {
  registerTaskAsync: (name: string, opts?: { minimumInterval?: number }) => Promise<void>;
  unregisterTaskAsync: (name: string) => Promise<void>;
  getStatusAsync: () => Promise<number>;
  BackgroundTaskResult: { Success: number; Failed: number };
  BackgroundTaskStatus: { Restricted: number; Available: number };
};

let taskManager: TaskManagerModule | null = null;
let backgroundTask: BackgroundTaskModule | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  taskManager = require('expo-task-manager');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  backgroundTask = require('expo-background-task');
} catch {
  taskManager = null;
  backgroundTask = null;
}

/** Whether this install has what background checking needs. */
export const backgroundSupported = taskManager !== null && backgroundTask !== null;

/** One background run: open the databases, then sync every channel (which also checks keywords and notifies). */
async function runOnce(): Promise<void> {
  await initDatabase();
  await initSourcesDb();
  // Ticket reminders: look at the tracked websites (the check skips itself when it ran a moment ago).
  const sites = checkTicketWebsites({ budgetMs: 20_000 }).catch(() => 0);
  if ((await getTelegramAutoSyncInterval()) > 0) {
    const token = (await getSetting('telegram_bot_token')) || '';
    // Only new posts and keyword checks: the long photo/PDF backfill waits for the app to be open.
    setLightSync(true);
    const { newMessagesTotal } = await syncAllActiveTelegramChannels(token);
    // Ship movements in the new posts, a small amount only: the task has little time.
    if (newMessagesTotal > 0) await processNewShipPosts({ maxPosts: 100 }).catch(() => undefined);
  }
  await sites;
}

// A task has to be defined as the app's code loads, before the system can run it.
if (taskManager && backgroundTask) {
  const result = backgroundTask.BackgroundTaskResult;
  try {
    taskManager.defineTask(TELEGRAM_BACKGROUND_TASK, async () => {
      try {
        await runOnce();
        return result.Success;
      } catch (err) {
        console.warn('[telegram-background] Sync failed:', err);
        return result.Failed;
      }
    });
  } catch (err) {
    // Not every platform (the web preview) can run background tasks.
    console.warn('[telegram-background] Could not define the task:', err);
  }
}

export type BackgroundState = 'unsupported' | 'restricted' | 'off' | 'on';

/**
 * Make the registered task match the interval setting: registered at the
 * setting (or 15 minutes if shorter) when it is on, removed when it is Off.
 */
export async function applyBackgroundSync(settingMinutes: number): Promise<BackgroundState> {
  if (!backgroundTask) return 'unsupported';
  try {
    const status = await backgroundTask.getStatusAsync();
    if (status !== backgroundTask.BackgroundTaskStatus.Available) return 'restricted';
    // Registered again each time so a changed interval takes hold.
    await backgroundTask.unregisterTaskAsync(TELEGRAM_BACKGROUND_TASK).catch(() => {});
    // A ticket reminder needs the websites looked at every 15 minutes, whatever the Telegram wait is.
    const waiting = await hasActiveTicketWatches();
    const base = backgroundMinutes(settingMinutes);
    const minutes = waiting ? Math.min(base ?? BACKGROUND_MIN_MINUTES, BACKGROUND_MIN_MINUTES) : base;
    if (minutes === null) return 'off';
    await backgroundTask.registerTaskAsync(TELEGRAM_BACKGROUND_TASK, { minimumInterval: minutes });
    return 'on';
  } catch (err) {
    console.warn('[telegram-background] Could not set up background checks:', err);
    return 'restricted';
  }
}
