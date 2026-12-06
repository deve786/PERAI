/**
 * Instant Telegram keyword alerts, from a server.
 *
 * The app only checks Telegram on a schedule. A small function on Supabase
 * (supabase/functions/telegram-keyword-push) checks the channels every minute
 * and sends a real push notification to this phone, even with the app closed.
 * For it to know what to watch, the phone copies its keywords and public
 * channels to three small tables, and registers this phone's push address.
 *
 * Needs a build of the app with push set up (Firebase) and the server part
 * deployed. Everything here fails quietly when either is missing, and the
 * ordinary on-phone checks carry on as before.
 */
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { getSetting, setSetting } from '@/db/queries';
import { currentUserId, getSupabase, isConfigured } from '@/sync/client';
import { getSourcesDb } from './client';

export const SERVER_PUSH_KEY = 'telegram_server_push';

export type ServerPushState =
  | 'off'
  | 'not-configured' // no Supabase project in this app
  | 'signed-out' // Backup is not signed in
  | 'no-permission' // notifications blocked on the phone
  | 'no-push' // this install has no push set up (older app)
  | 'no-server' // the tables are not on the server yet
  | 'on';

export async function serverPushWanted(): Promise<boolean> {
  return (await getSetting(SERVER_PUSH_KEY)) === 'on';
}

let lastError = '';

/** Why the last attempt to get a push address failed, for showing on the screen. */
export function lastPushError(): string {
  return lastError;
}

/** The phone's push address, or null when this install cannot have one. */
async function getPushToken(): Promise<string | null> {
  if (Platform.OS === 'web') return null;
  const projectId = (Constants?.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId;
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('telegram-keywords', {
        name: 'Telegram keyword alerts',
        importance: Notifications.AndroidImportance.HIGH,
        enableVibrate: true,
      });
    }
    const token = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    return token.data;
  } catch (err) {
    lastError = err instanceof Error ? err.message : String(err);
    console.warn('[server-push] No push token:', err);
    return null;
  }
}

/** Copy this phone's public channels and keywords to the server, so it knows what to watch. */
export async function syncWatchToServer(): Promise<void> {
  if (!isConfigured() || !(await serverPushWanted())) return;
  const userId = await currentUserId();
  if (!userId) return;
  const supabase = getSupabase();
  const db = await getSourcesDb();

  // Channels: public ones only (a handle ending in _bot is a bot, not a channel).
  const channels = await db.getAllAsync<{ channel_username: string }>('SELECT channel_username FROM telegram_channels');
  const handles = [...new Set(channels.map((c) => c.channel_username.replace(/^@/, '').trim()).filter((h) => h && !h.toLowerCase().endsWith('_bot')))];
  const { data: have } = await supabase.from('telegram_watch_channels').select('handle');
  const present = new Set((have ?? []).map((r: { handle: string }) => r.handle));
  const add = handles.filter((h) => !present.has(h));
  // New channels start at 0, which means "just note where it is up to".
  if (add.length > 0) await supabase.from('telegram_watch_channels').insert(add.map((handle) => ({ user_id: userId, handle })));
  const drop = [...present].filter((h) => !handles.includes(h));
  if (drop.length > 0) await supabase.from('telegram_watch_channels').delete().in('handle', drop);

  // Keywords with their dates.
  const { listKeywords } = await import('./telegramKeywords');
  // Only keywords that are switched on are watched by the server.
  const keywords = (await listKeywords()).filter((k) => k.enabled === 1);
  if (keywords.length > 0) {
    await supabase.from('telegram_watch_keywords').upsert(
      keywords.map((k) => ({ user_id: userId, keyword: k.keyword, starts_at: k.starts_at, ends_at: k.ends_at, created_at: k.created_at })),
      { onConflict: 'user_id,keyword' }
    );
  }
  const names = keywords.map((k) => k.keyword);
  const { data: haveKw } = await supabase.from('telegram_watch_keywords').select('keyword');
  const staleKw = (haveKw ?? []).map((r: { keyword: string }) => r.keyword).filter((k: string) => !names.includes(k));
  if (staleKw.length > 0) await supabase.from('telegram_watch_keywords').delete().in('keyword', staleKw);
}

let pending: ReturnType<typeof setTimeout> | null = null;

/** After a keyword or channel changes: tell the server soon (changes in quick succession go as one). */
export function scheduleWatchSync(): void {
  if (pending) clearTimeout(pending);
  pending = setTimeout(() => {
    pending = null;
    void syncWatchToServer().catch((err) => console.warn('[server-push] Could not update the server:', err));
  }, 1500);
}

/** Turn server alerts on: register this phone, copy what to watch. Returns how it went. */
export async function enableServerPush(): Promise<ServerPushState> {
  if (!isConfigured()) return 'not-configured';
  const userId = await currentUserId();
  if (!userId) return 'signed-out';

  const perms = await Notifications.getPermissionsAsync();
  const granted = perms.granted || (perms.canAskAgain && (await Notifications.requestPermissionsAsync()).granted);
  if (!granted) return 'no-permission';

  const token = await getPushToken();
  if (!token) return 'no-push';

  const { error } = await getSupabase().from('push_tokens').upsert({ user_id: userId, token, updated_at: new Date().toISOString() }, { onConflict: 'user_id,token' });
  if (error) return 'no-server';

  await setSetting(SERVER_PUSH_KEY, 'on');
  try {
    await syncWatchToServer();
  } catch (err) {
    console.warn('[server-push] Could not copy keywords:', err);
    return 'no-server';
  }
  return 'on';
}

export async function disableServerPush(): Promise<void> {
  await setSetting(SERVER_PUSH_KEY, 'off');
  try {
    const token = await getPushToken();
    if (token && isConfigured() && (await currentUserId())) {
      await getSupabase().from('push_tokens').delete().eq('token', token);
    }
  } catch {
    // The server stops sending to a phone that no longer has the app anyway.
  }
}

/** Each time the app opens: keep this phone's address and the watch lists up to date. */
export async function refreshServerPush(): Promise<void> {
  if (!(await serverPushWanted())) return;
  const state = await enableServerPush();
  if (state !== 'on') console.warn('[server-push] Not active:', state);
}
