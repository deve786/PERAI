import { useEffect, type ReactNode } from 'react';

import { useDb } from '@cv/db/DbProvider';
import { getDefaultProfile } from '@cv/features/profiles/queries';
import { reconcileReminders } from '@cv/features/reminders/sync';
import { cleanupOrphanFilesDaily } from '@cv/features/documents/cleanup';
import { getSetting } from '@cv/features/settings/queries';
import { applyTheme, isThemePreference } from '@cv/features/settings/theme';
import { useAppStore } from '@cv/store/app';

import { hasPin } from './pin';

/** Loads the settings that drive routing (onboarding / lock) before any screen renders. */
export function AppGate({ children }: { children: ReactNode }) {
  const db = useDb();
  const ready = useAppStore((s) => s.ready);
  const dataVersion = useAppStore((s) => s.dataVersion);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [done, autoLock, bio, screenshots, theme, profile, pin, pinOn] = await Promise.all([
        getSetting(db, 'onboarding_done'),
        getSetting(db, 'auto_lock_seconds'),
        getSetting(db, 'biometrics_enabled'),
        getSetting(db, 'block_screenshots'),
        getSetting(db, 'theme'),
        getDefaultProfile(db),
        hasPin(),
        getSetting(db, 'pin_enabled'),
      ]);
      if (cancelled) return;
      applyTheme(isThemePreference(theme) ? theme : 'system');
      const onboardingDone = done === 'true' && !!profile;
      useAppStore.getState().setReady({
        onboardingDone,
        // With the PIN lock switched off in Settings, nothing asks for a PIN.
        needsPin: onboardingDone && !pin && pinOn !== 'false',
        locked: onboardingDone && pin ? useAppStore.getState().locked : false,
        autoLockSeconds: Number(autoLock) || 60,
        biometricsEnabled: bio === 'true',
        blockScreenshots: screenshots !== 'false',
        currentProfileId: profile?.id ?? null,
      });
      if (onboardingDone) {
        void reconcileReminders(db).catch(() => undefined);
        void cleanupOrphanFilesDaily(db).catch(() => undefined);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [db, dataVersion]);

  return ready ? <>{children}</> : null;
}
