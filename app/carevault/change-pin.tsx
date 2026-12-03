import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';

import { Screen } from '@cv/components/ui';
import { PinPad } from '@cv/features/security/components/PinPad';
import {
  cooldownRemainingMs,
  loadLockout,
  MAX_ATTEMPTS,
  registerFailure,
  saveLockout,
} from '@cv/features/security/lockout';
import { savePin, verifyPin } from '@cv/features/security/pin';
import { strings } from '@cv/lib/strings';
import { toast } from '@cv/store/toast';

type Phase = 'current' | 'new' | 'confirm';

const TITLES: Record<Phase, string> = {
  current: 'Enter your current PIN',
  new: 'Choose a new PIN',
  confirm: 'Confirm your new PIN',
};

export default function ChangePin() {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>('current');
  const [firstNew, setFirstNew] = useState('');
  const [error, setError] = useState<string>();
  const [resetKey, setResetKey] = useState(0);

  const clear = () => setResetKey((k) => k + 1);

  const handle = async (pin: string) => {
    if (phase === 'current') {
      const lock = await loadLockout();
      const wait = cooldownRemainingMs(lock, Date.now());
      if (wait > 0) {
        setError(strings.security.cooldown(Math.ceil(wait / 1000)));
        return clear();
      }
      if (await verifyPin(pin)) {
        await saveLockout({ fails: 0, until: 0 });
        setError(undefined);
        setPhase('new');
      } else {
        const next = registerFailure(lock, Date.now());
        await saveLockout(next);
        setError(
          next.until > 0
            ? strings.security.cooldown(30)
            : strings.security.wrongPin(MAX_ATTEMPTS - next.fails),
        );
      }
      return clear();
    }
    if (phase === 'new') {
      setFirstNew(pin);
      setError(undefined);
      setPhase('confirm');
      return clear();
    }
    if (pin !== firstNew) {
      setError(strings.onboarding.pinMismatch);
      setPhase('new');
      return clear();
    }
    await savePin(pin);
    toast.success('PIN changed');
    router.back();
  };

  return (
    <Screen scroll={false} noTopInset>
      <Stack.Screen options={{ headerShown: true, title: 'Change PIN' }} />
      <PinPad
        title={TITLES[phase]}
        error={error}
        resetKey={resetKey}
        onComplete={(pin) => void handle(pin)}
      />
    </Screen>
  );
}
