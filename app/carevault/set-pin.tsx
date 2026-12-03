import { useState } from 'react';

import { useDb } from '@cv/db/DbProvider';
import { setSetting } from '@cv/features/settings/queries';
import { Text } from '@cv/components/ui/Text';

import { Screen } from '@cv/components/ui';
import { PinPad } from '@cv/features/security/components/PinPad';
import { savePin } from '@cv/features/security/pin';
import { useAppStore } from '@cv/store/app';
import { strings } from '@cv/lib/strings';

/** Shown when data exists but this device has no PIN yet (e.g. right after restoring a backup). */
export default function SetPinScreen() {
  const db = useDb();
  const [first, setFirst] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  const [resetKey, setResetKey] = useState(0);

  const handleComplete = async (pin: string) => {
    if (first === null) {
      setFirst(pin);
      setError(undefined);
      setResetKey((k) => k + 1);
      return;
    }
    if (pin !== first) {
      setFirst(null);
      setError(strings.onboarding.pinMismatch);
      setResetKey((k) => k + 1);
      return;
    }
    await savePin(pin);
    await setSetting(db, 'pin_enabled', 'true');
    const app = useAppStore.getState();
    app.setNeedsPin(false);
    app.setLocked(false);
  };

  return (
    <Screen scroll={false}>
      <Text className="mb-6 text-center text-base text-neutral-600 dark:text-neutral-400">
        Choose a PIN to protect your records on this phone.
      </Text>
      <PinPad
        title={first === null ? strings.onboarding.pinCreate : strings.onboarding.pinConfirm}
        error={error}
        resetKey={resetKey}
        onComplete={(pin) => void handleComplete(pin)}
      />
    </Screen>
  );
}
