import { useRouter } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { Bell, Fingerprint } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { Button, Card, Screen, useThemeColors } from '@cv/components/ui';
import { useDb } from '@cv/db/DbProvider';
import { createProfile } from '@cv/features/profiles/queries';
import { authenticateBiometric, biometricsAvailable } from '@cv/features/security/biometrics';
import { useOnboardingStore } from '@cv/features/security/onboardingStore';
import { savePin } from '@cv/features/security/pin';
import { setSetting } from '@cv/features/settings/queries';
import { strings } from '@cv/lib/strings';
import { useAppStore } from '@cv/store/app';
import { toast } from '@cv/store/toast';

export default function Permissions() {
  const db = useDb();
  const router = useRouter();
  const colors = useThemeColors();
  const [bioAvailable, setBioAvailable] = useState(false);
  const [bioOn, setBioOn] = useState(false);
  const [notifOn, setNotifOn] = useState(false);
  const [finishing, setFinishing] = useState(false);

  useEffect(() => {
    biometricsAvailable().then(setBioAvailable, () => setBioAvailable(false));
  }, []);

  const enableBiometrics = async () => {
    const ok = await authenticateBiometric(strings.security.biometricConfirm);
    setBioOn(ok);
    if (!ok) toast.error(strings.security.biometricFailed);
  };

  const enableNotifications = async () => {
    const res = await Notifications.requestPermissionsAsync();
    setNotifOn(res.granted);
    if (!res.granted) toast.info(strings.onboarding.notificationsDenied);
  };

  const finish = async () => {
    const { profile, pin, reset } = useOnboardingStore.getState();
    if (!profile || !pin) {
      router.replace('/carevault/(onboarding)');
      return;
    }
    setFinishing(true);
    try {
      const profileId = await createProfile(db, { ...profile, relation: 'self', isDefault: true });
      await savePin(pin);
      await setSetting(db, 'biometrics_enabled', bioOn ? 'true' : 'false');
      await setSetting(db, 'onboarding_done', 'true');
      reset();
      const app = useAppStore.getState();
      app.setBiometricsEnabled(bioOn);
      app.setCurrentProfileId(profileId);
      app.setLocked(false);
      app.setOnboardingDone(true);
    } catch {
      toast.error(strings.errors.generic);
      setFinishing(false);
    }
  };

  return (
    <Screen
      footer={
        <Button title={strings.onboarding.finish} fullWidth loading={finishing} onPress={finish} />
      }
    >
      <Text
        accessibilityRole="header"
        className="text-2xl font-semibold text-neutral-900 dark:text-neutral-50"
      >
        {strings.onboarding.permissionsTitle}
      </Text>

      {bioAvailable ? (
        <Card className="gap-3">
          <View className="flex-row items-center gap-3">
            <Fingerprint size={28} color={colors.accent} />
            <Text className="flex-1 text-lg font-semibold text-neutral-900 dark:text-neutral-50">
              {strings.onboarding.biometricTitle}
            </Text>
          </View>
          <Text className="text-base text-neutral-600 dark:text-neutral-400">
            {strings.onboarding.biometricBody}
          </Text>
          <Button
            title={bioOn ? strings.onboarding.enabled : strings.onboarding.enableBiometric}
            variant={bioOn ? 'secondary' : 'primary'}
            disabled={bioOn}
            onPress={enableBiometrics}
          />
        </Card>
      ) : null}

      <Card className="gap-3">
        <View className="flex-row items-center gap-3">
          <Bell size={28} color={colors.accent} />
          <Text className="flex-1 text-lg font-semibold text-neutral-900 dark:text-neutral-50">
            {strings.onboarding.notificationsTitle}
          </Text>
        </View>
        <Text className="text-base text-neutral-600 dark:text-neutral-400">
          {strings.onboarding.notificationsBody}
        </Text>
        <Button
          title={notifOn ? strings.onboarding.enabled : strings.onboarding.allowNotifications}
          variant={notifOn ? 'secondary' : 'primary'}
          disabled={notifOn}
          onPress={enableNotifications}
        />
      </Card>
    </Screen>
  );
}
