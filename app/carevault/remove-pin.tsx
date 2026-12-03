import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';
import { Text } from '@cv/components/ui/Text';

import { Screen } from '@cv/components/ui';
import { useDb } from '@cv/db/DbProvider';
import { PinPad } from '@cv/features/security/components/PinPad';
import {
  cooldownRemainingMs,
  loadLockout,
  MAX_ATTEMPTS,
  registerFailure,
  saveLockout,
} from '@cv/features/security/lockout';
import { clearPin, verifyPin } from '@cv/features/security/pin';
import { setSetting } from '@cv/features/settings/queries';
import { strings } from '@cv/lib/strings';
import { useAppStore } from '@cv/store/app';
import { toast } from '@cv/store/toast';

/** Switches the PIN lock off after the current PIN is entered. */
export default function RemovePin() {
  const router = useRouter();
  const db = useDb();
  const [error, setError] = useState<string>();
  const [resetKey, setResetKey] = useState(0);
  const clear = () => setResetKey((k) => k + 1);

  const handle = async (pin: string) => {
    const lock = await loadLockout();
    const wait = cooldownRemainingMs(lock, Date.now());
    if (wait > 0) {
      setError(strings.security.cooldown(Math.ceil(wait / 1000)));
      return clear();
    }
    if (!(await verifyPin(pin))) {
      const next = registerFailure(lock, Date.now());
      await saveLockout(next);
      setError(
        next.until > 0
          ? strings.security.cooldown(30)
          : strings.security.wrongPin(MAX_ATTEMPTS - next.fails),
      );
      return clear();
    }
    await saveLockout({ fails: 0, until: 0 });
    await clearPin();
    await setSetting(db, 'pin_enabled', 'false');
    await setSetting(db, 'biometrics_enabled', 'false');
    const app = useAppStore.getState();
    app.setBiometricsEnabled(false);
    app.setNeedsPin(false);
    app.setLocked(false);
    toast.success('PIN lock removed');
    router.back();
  };

  return (
    <Screen scroll={false} noTopInset>
      <Stack.Screen options={{ headerShown: true, title: 'Remove PIN' }} />
      <Text className="mb-4 text-center text-base text-neutral-600 dark:text-neutral-400">
        Anyone who opens this phone will be able to open CareVault. Your records stay encrypted on
        the phone.
      </Text>
      <PinPad
        title="Enter your PIN to remove it"
        error={error}
        resetKey={resetKey}
        onComplete={(pin) => void handle(pin)}
      />
    </Screen>
  );
}
