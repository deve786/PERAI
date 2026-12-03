import { Fingerprint } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';

import { Button, Screen } from '@cv/components/ui';
import { authenticateBiometric, biometricsAvailable } from '@cv/features/security/biometrics';
import { PinPad } from '@cv/features/security/components/PinPad';
import {
  cooldownRemainingMs,
  loadLockout,
  MAX_ATTEMPTS,
  registerFailure,
  saveLockout,
  type LockoutState,
} from '@cv/features/security/lockout';
import { verifyPin } from '@cv/features/security/pin';
import { strings } from '@cv/lib/strings';
import { useAppStore } from '@cv/store/app';

export default function LockScreen() {
  const biometricsEnabled = useAppStore((s) => s.biometricsEnabled);
  const setLocked = useAppStore((s) => s.setLocked);
  const [lockout, setLockout] = useState<LockoutState>({ fails: 0, until: 0 });
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState<string>();
  const [resetKey, setResetKey] = useState(0);
  const [bioReady, setBioReady] = useState(false);

  const remainingMs = cooldownRemainingMs(lockout, now);
  const coolingDown = remainingMs > 0;

  useEffect(() => {
    loadLockout().then(setLockout);
  }, []);

  // Tick once a second while the cooldown is running.
  useEffect(() => {
    if (!coolingDown) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [coolingDown]);

  const tryBiometric = useCallback(async () => {
    if (!(await authenticateBiometric(strings.security.biometricPrompt))) return;
    await saveLockout({ fails: 0, until: 0 });
    setLocked(false);
  }, [setLocked]);

  // Auto-prompt biometrics when the screen appears.
  useEffect(() => {
    if (!biometricsEnabled) return;
    biometricsAvailable().then((ok) => {
      setBioReady(ok);
      if (ok) void tryBiometric();
    });
  }, [biometricsEnabled, tryBiometric]);

  const handlePin = async (pin: string) => {
    const t = Date.now();
    setNow(t);
    if (await verifyPin(pin)) {
      await saveLockout({ fails: 0, until: 0 });
      setLocked(false);
      return;
    }
    const next = registerFailure(lockout, t);
    setLockout(next);
    await saveLockout(next);
    setError(next.until > 0 ? undefined : strings.security.wrongPin(MAX_ATTEMPTS - next.fails));
    setResetKey((k) => k + 1);
  };

  return (
    <Screen scroll={false}>
      <View className="flex-1 items-center justify-center gap-4">
        <PinPad
          title={strings.security.unlockTitle}
          error={coolingDown ? strings.security.cooldown(Math.ceil(remainingMs / 1000)) : error}
          disabled={coolingDown}
          resetKey={resetKey}
          onComplete={handlePin}
        />
        {biometricsEnabled && bioReady ? (
          <Button
            title={strings.security.unlockWithBiometric}
            variant="ghost"
            icon={Fingerprint}
            onPress={tryBiometric}
          />
        ) : null}
      </View>
    </Screen>
  );
}
