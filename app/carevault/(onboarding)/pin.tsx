import { useRouter } from 'expo-router';
import { useState } from 'react';

import { Button, Screen } from '@cv/components/ui';
import { PinPad } from '@cv/features/security/components/PinPad';
import { useOnboardingStore } from '@cv/features/security/onboardingStore';
import { strings } from '@cv/lib/strings';

export default function SetPin() {
  const router = useRouter();
  const setPin = useOnboardingStore((s) => s.setPin);
  const [first, setFirst] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  const [resetKey, setResetKey] = useState(0);

  const handleComplete = (pin: string) => {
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
    setPin(pin);
    router.push('/carevault/(onboarding)/permissions');
  };

  return (
    <Screen scroll={false}>
      <PinPad
        title={first === null ? strings.onboarding.pinCreate : strings.onboarding.pinConfirm}
        subtitle={first === null ? strings.onboarding.pinSubtitle : undefined}
        error={error}
        resetKey={resetKey}
        onComplete={handleComplete}
      />
      {first !== null ? (
        <Button
          title={strings.common.cancel}
          variant="ghost"
          onPress={() => {
            setFirst(null);
            setResetKey((k) => k + 1);
          }}
        />
      ) : null}
    </Screen>
  );
}
