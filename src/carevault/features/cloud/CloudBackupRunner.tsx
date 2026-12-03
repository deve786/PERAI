import NetInfo from '@react-native-community/netinfo';
import { addDatabaseChangeListener } from 'expo-sqlite';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { useDb } from '@cv/db/DbProvider';
import { useAppStore } from '@cv/store/app';

import { DEBOUNCE_MS, MIN_GAP_MS, shouldRunNow } from './schedule';
import { cloudConfigured, runCloudBackup, wifiOnly } from './service';
import { getStoredDataKey, patchState, readState } from './state';

/**
 * Mount once. Any change to the data (add, edit, delete) marks the backup as out of date; one minute
 * after the last change the phone uploads an encrypted backup. Also runs on start, when the app returns
 * to the foreground and when the connection comes back.
 */
export function CloudBackupRunner() {
  const db = useDb();
  const unlocked = useAppStore((s) => s.onboardingDone && !s.locked && !s.needsPin);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastAttempt = useRef(0);
  const changedWhileRunning = useRef(false);

  useEffect(() => {
    if (!unlocked || !cloudConfigured()) return;
    let alive = true;

    const tryRun = async () => {
      const key = await getStoredDataKey();
      const net = await NetInfo.fetch();
      const verdict = shouldRunNow({
        enabled: !!key,
        dirty: readState().dirty,
        running: readState().running,
        online: net.isConnected !== false && net.isInternetReachable !== false,
        onWifi: net.type === 'wifi' || net.type === 'ethernet',
        wifiOnly: await wifiOnly(db),
        sinceLastAttemptMs: Date.now() - lastAttempt.current,
        minGapMs: MIN_GAP_MS,
      });
      if (!alive || !verdict.run) return;
      lastAttempt.current = Date.now();
      try {
        await runCloudBackup(db);
      } catch {
        // the error is stored in the state and shown in Settings → Cloud backup
      }
      // Edits made while the backup was running are not in it: back up again soon.
      if (changedWhileRunning.current) {
        changedWhileRunning.current = false;
        patchState({ dirty: true });
        schedule();
      }
    };

    const schedule = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void tryRun(), DEBOUNCE_MS);
    };

    const sub = addDatabaseChangeListener(() => {
      if (readState().running) {
        changedWhileRunning.current = true;
      } else {
        patchState({ dirty: true });
        schedule();
      }
    });
    const net = NetInfo.addEventListener(() => void tryRun());
    const app = AppState.addEventListener('change', (s) => {
      if (s === 'active') void tryRun();
    });
    void tryRun();

    return () => {
      alive = false;
      sub.remove();
      net();
      app.remove();
      if (timer.current) clearTimeout(timer.current);
    };
  }, [db, unlocked]);

  return null;
}
