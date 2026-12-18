import { AskPill } from '@/components/AskPill';
import { SnackbarHost } from '@/components/SnackbarHost';
import {
  IBMPlexMono_400Regular,
  IBMPlexMono_500Medium,
} from '@expo-google-fonts/ibm-plex-mono';
import {
  IBMPlexSans_400Regular,
  IBMPlexSans_500Medium,
  IBMPlexSans_600SemiBold,
  useFonts,
} from '@expo-google-fonts/ibm-plex-sans';
import { ShareIntentProvider } from 'expo-share-intent';
import { Stack, type ErrorBoundaryProps } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { UpdateBanner } from '@/components/UpdateBanner';
import { initDatabase } from '@/db/client';
import { getSetting } from '@/db/queries';
import { initSourcesDb } from '@/sources/client';
import { startOverdueSweep } from '@/overdue';
import { startReminderSync } from '@/reminders';
import { applySavedVoiceLanguage } from '@/settings';
import { DialogHost } from '@/components/DialogHost';
import { ShareProcessingOverlay } from '@/components/ShareProcessingOverlay';
import { ThemeProvider, useTheme } from '@/ThemeContext';
import { ThemeProvider as ExpenseThemeProvider } from '@/expense/theme';
import { COLORS, SPACE, TYPE } from '@/theme';
import { useAutoUpdate } from '@/useAutoUpdate';
import { useNotificationActions } from '@/useNotificationActions';
import { useShareIntentCapture } from '@/useShareIntentCapture';
import { startWidgetSync } from '@/widget/widgetSync';
import { useSync as useExpenseSync } from '@/expense/sync/useSync';
import { startTelegramAutoSync } from '@/sources/telegramAutoSync';
import { startAutoEntries } from '@/expense/autoEntriesDb';
import { refreshServerPush } from '@/sources/serverPush';
import { applyBackgroundSync } from '@/sources/telegramBackground';
import { getTelegramAutoSyncInterval } from '@/settings';

/**
 * Without this, an error while rendering any screen unmounts the whole app
 * and leaves nothing but Android's bare window behind — a blank screen with
 * no clue why. Uses the static tokens, since the theme may be what failed.
 */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <View style={styles.gate}>
      <Text style={[TYPE.label, { color: COLORS.alert }]}>SOMETHING BROKE</Text>
      <Text style={[TYPE.body, styles.gateText]}>{error.message}</Text>
      <Pressable onPress={() => void retry()} hitSlop={12}>
        <Text style={TYPE.label}>TRY AGAIN</Text>
      </Pressable>
    </View>
  );
}

/** Rejects if the work takes longer than `ms`, so a stuck database cannot leave a blank screen. */
function withTimeout<T>(work: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export default function RootLayout() {
  const [dbReady, setDbReady] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);

  useAutoUpdate();
  // Done and Tomorrow on a reminder, and the weekly review notification.
  useNotificationActions(dbReady);

  // Once the database is open, keep scheduled reminders in step with it.
  useEffect(() => (dbReady ? startReminderSync() : undefined), [dbReady]);
  // Anything whose time has gone by is recorded as done, not just drawn struck.
  useEffect(() => (dbReady ? startOverdueSweep() : undefined), [dbReady]);
  useEffect(() => (dbReady ? startWidgetSync() : undefined), [dbReady]);
  useEffect(() => (dbReady ? startTelegramAutoSync() : undefined), [dbReady]);
  // Monthly salary and SIP entries that have come due are added as the app opens.
  useEffect(() => (dbReady ? startAutoEntries() : undefined), [dbReady]);
  // Server alerts: keep this phone's push address and the watch lists current.
  useEffect(() => {
    if (dbReady) void refreshServerPush().catch(() => {});
  }, [dbReady]);
  // And the same checks while the app is closed, where this install supports it.
  useEffect(() => {
    if (!dbReady) return;
    void getTelegramAutoSyncInterval().then(applyBackgroundSync).catch(() => {});
  }, [dbReady]);

  // The recognizer follows the phone's own English unless a language was saved.
  useEffect(() => {
    if (dbReady) void applySavedVoiceLanguage();
  }, [dbReady]);

  const [fontsReady] = useFonts({
    IBMPlexSans_400Regular,
    IBMPlexSans_500Medium,
    IBMPlexSans_600SemiBold,
    IBMPlexMono_400Regular,
    IBMPlexMono_500Medium,
  });

  // Deferred to an effect rather than module scope: opening SQLite blocks the
  // JS thread, and doing that during module evaluation deadlocks the wasm
  // worker on web. By the time this runs the thread is idle.
  const resetWebStorage = useCallback(async () => {
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && 'storage' in navigator) {
        const root = await navigator.storage.getDirectory();
        // @ts-ignore
        for await (const [name] of root) {
          await root.removeEntry(name, { recursive: true });
        }
        window.location.reload();
      }
    } catch {
      window.location.reload();
    }
  }, []);

  // Deferred to an effect rather than module scope: opening SQLite blocks the
  // JS thread, and doing that during module evaluation deadlocks the wasm
  // worker on web. By the time this runs the thread is idle.
  const openDb = useCallback(() => {
    setDbError(null);
    let attempts = 0;
    const tryInit = async () => {
      try {
        // Open sequentially on web to avoid concurrent OPFS access handle races
        // The main database must open, but never forever: after 15 seconds the error screen
        // (with Retry) replaces the blank one.
        await withTimeout(initDatabase(), 15000, 'The main database is busy');
        // The Telegram/documents database is secondary. If it is held up (for example by a
        // background sync), the app still opens; it is set up properly the next time.
        await withTimeout(initSourcesDb(), 6000, 'The sources database is busy').catch((err) =>
          console.warn('Sources database not ready at start:', err)
        );
        setDbReady(true);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const isLockOrVfsError =
          msg.includes('createSyncAccessHandle') ||
          msg.includes('NoModificationAllowedError') ||
          msg.includes('sqlite3_open_v2') ||
          msg.includes('cannot create file');
        // On web, if another tab or worker is still holding the lock, auto-retry up to 3 times
        if (Platform.OS === 'web' && isLockOrVfsError && attempts < 3) {
          attempts++;
          setTimeout(tryInit, attempts * 500);
          return;
        }
        setDbError(msg);
      }
    };
    void tryInit();
  }, []);

  useEffect(() => {
    openDb();
  }, [openDb]);

  // The gate screens below run before the database (and so the saved theme
  // preference) can be trusted, and only for well under a second — they use
  // the static light tokens rather than waiting on ThemeProvider.
  let content;
  if (dbError) {
    const isLockError =
      dbError.includes('createSyncAccessHandle') ||
      dbError.includes('NoModificationAllowedError') ||
      dbError.includes('sqlite3_open_v2') ||
      dbError.includes('cannot create file');
    content = (
      <View style={styles.gate}>
        <Text style={[TYPE.label, { color: COLORS.alert }]}>
          {isLockError ? 'DATABASE LOCKED' : 'DATABASE ERROR'}
        </Text>
        <Text style={[TYPE.body, styles.gateText]}>
          {isLockError
            ? 'The database handle is locked or busy. Please close duplicate PERAI tabs and click Retry, or Reset Storage if it persists.'
            : `The database could not be opened: ${dbError}`}
        </Text>
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 18 }}>
          <Pressable
            onPress={openDb}
            style={({ pressed }) => ({
              paddingVertical: 10,
              paddingHorizontal: 22,
              backgroundColor: COLORS.moss,
              borderRadius: 12,
              opacity: pressed ? 0.75 : 1,
            })}
          >
            <Text style={{ color: COLORS.onAccent, fontFamily: 'IBMPlexSans_600SemiBold', fontSize: 15 }}>
              Retry
            </Text>
          </Pressable>
          {Platform.OS === 'web' && (
            <Pressable
              onPress={resetWebStorage}
              style={({ pressed }) => ({
                paddingVertical: 10,
                paddingHorizontal: 16,
                backgroundColor: COLORS.alertSoft,
                borderWidth: 1,
                borderColor: COLORS.rule,
                borderRadius: 12,
                opacity: pressed ? 0.75 : 1,
              })}
            >
              <Text style={{ color: COLORS.alert, fontFamily: 'IBMPlexSans_600SemiBold', fontSize: 15 }}>
                Reset Storage
              </Text>
            </Pressable>
          )}
        </View>
      </View>
    );
  } else if (!dbReady || !fontsReady) {
    // Hold the blank ground rather than flashing a spinner: both the fonts
    // and the database resolve in well under a second.
    content = <View style={styles.gate} />;
  } else {
    content = (
      <ThemeProvider>
        <ExpenseThemeProvider>
          <ThemedApp />
        </ExpenseThemeProvider>
      </ThemeProvider>
    );
  }

  // Mounted this high, and above every gate, so a share that arrives before
  // the database opens is still held by the native side and not missed —
  // see useShareIntentCapture, which does the actual filing once ThemedApp
  // (and so the database) is up.
  return <ShareIntentProvider>{content}</ShareIntentProvider>;
}

/** Split out so it can call `useTheme()` — only valid inside ThemeProvider. */
function ThemedApp() {
  const { colors, scheme } = useTheme();
  useExpenseSync();
  useShareIntentCapture();

  return (
    <>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.paper },
        }}
      >
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="today" />
        <Stack.Screen name="lists" />
        <Stack.Screen name="telegram-alerts" />
        <Stack.Screen name="ships" />
        <Stack.Screen name="ticket-alerts" />
        <Stack.Screen name="ticket-requests" />
        <Stack.Screen name="ticket-request-edit" options={{ presentation: 'modal' }} />
        <Stack.Screen name="telegram-alert/[id]" />
        <Stack.Screen name="notes" />
        <Stack.Screen name="timeline" />
        <Stack.Screen name="expense-history" />
        <Stack.Screen name="expense-analytics" />
        <Stack.Screen name="settings" />
        <Stack.Screen name="preview" options={{ presentation: 'modal' }} />
        <Stack.Screen name="account" options={{ presentation: 'modal' }} />
        <Stack.Screen name="logs" options={{ presentation: 'modal' }} />
        <Stack.Screen name="review" options={{ presentation: 'modal' }} />
        <Stack.Screen name="entry/[id]" options={{ presentation: 'modal' }} />
        <Stack.Screen name="expense/expense" options={{ presentation: 'modal' }} />
        <Stack.Screen name="expense/income" options={{ presentation: 'modal' }} />
        <Stack.Screen name="expense/recurring" options={{ presentation: 'modal' }} />
        <Stack.Screen name="expense/categories" options={{ presentation: 'modal' }} />
        <Stack.Screen name="expense/account" options={{ presentation: 'modal' }} />
        <Stack.Screen name="expense/whats-new" options={{ presentation: 'modal' }} />
        <Stack.Screen name="data-sources" options={{ presentation: 'modal' }} />
        <Stack.Screen name="carevault" />
      </Stack>
      <UpdateBanner />
      {/* The app's own popups, so a question about your record looks like the
          record rather than like Android. */}
      <AskPill />
      <SnackbarHost />
      <DialogHost />
      <ShareProcessingOverlay />
    </>
  );
}

const styles = StyleSheet.create({
  gate: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    padding: SPACE.page,
    backgroundColor: COLORS.paper,
  },
  gateText: { textAlign: 'center', maxWidth: 280 },
});
