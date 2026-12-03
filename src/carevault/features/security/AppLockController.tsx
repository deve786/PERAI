import { useEffect, useRef, useState } from 'react';
import { AppState, View, type AppStateStatus } from 'react-native';
import { Text } from '@cv/components/ui/Text';
import { ShieldCheck } from 'lucide-react-native';

import { strings } from '@cv/lib/strings';
import { useAppStore } from '@cv/store/app';

import { hasPin } from './pin';

/**
 * Locks the app after `autoLockSeconds` in the background and shows an opaque overlay
 * whenever the app is not active so the recent-apps switcher never shows health data.
 */
export function AppLockController() {
  const [obscured, setObscured] = useState(AppState.currentState !== 'active');
  const leftAt = useRef<number | null>(null);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (next: AppStateStatus) => {
      const app = useAppStore.getState();
      if (app.authInProgress) return; // system biometric prompt, not the user leaving

      if (next === 'active') {
        setObscured(false);
        const left = leftAt.current;
        leftAt.current = null;
        if (left !== null && app.onboardingDone && !app.locked) {
          const away = (Date.now() - left) / 1000;
          if (away >= app.autoLockSeconds) {
            hasPin().then((pin) => pin && useAppStore.getState().setLocked(true));
          }
        }
      } else {
        setObscured(true);
        if (leftAt.current === null) leftAt.current = Date.now();
      }
    });
    return () => sub.remove();
  }, []);

  if (!obscured) return null;
  return (
    <View
      pointerEvents="auto"
      className="absolute inset-0 items-center justify-center gap-3 bg-white dark:bg-neutral-950"
      style={{ zIndex: 9999, elevation: 9999 }}
    >
      <ShieldCheck size={56} color="#0F9D8A" />
      <Text className="text-xl font-semibold text-neutral-900 dark:text-neutral-50">
        {strings.app.name}
      </Text>
    </View>
  );
}
