import * as IntentLauncher from 'expo-intent-launcher';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { useEffect, useState } from 'react';
import { Linking, Platform, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { Button, Screen } from '@cv/components/ui';
import { toast } from '@cv/store/toast';

const PKG = Constants.expoConfig?.android?.package ?? 'app.myhealthlocker';

const Step = ({ n, title, body }: { n: number; title: string; body: string }) => (
  <View className="gap-1 rounded-card border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
    <Text className="text-lg font-semibold text-neutral-900 dark:text-neutral-50">
      {n}. {title}
    </Text>
    <Text className="text-base text-neutral-700 dark:text-neutral-300">{body}</Text>
  </View>
);

/** One-time guide: phones kill background work to save battery, which can delay reminders. */
export default function BatteryGuide() {
  const [granted, setGranted] = useState<boolean | null>(null);
  useEffect(() => {
    void Notifications.getPermissionsAsync().then((p) => setGranted(p.granted));
  }, []);

  const open = async (action: string, extra?: Record<string, unknown>) => {
    try {
      await IntentLauncher.startActivityAsync(action, extra);
    } catch {
      await Linking.openSettings();
    }
  };

  return (
    <Screen noTopInset>
      <Text className="text-base text-neutral-700 dark:text-neutral-300">
        To make sure medicine reminders arrive on time, even when the app is closed, check these
        settings once.
      </Text>

      <Step
        n={1}
        title="Allow notifications"
        body={
          granted
            ? 'Done — notifications are allowed.'
            : 'Notifications are off. Turn them on so reminders can show.'
        }
      />
      {!granted ? (
        <Button
          title="Allow notifications"
          fullWidth
          onPress={async () => {
            const r = await Notifications.requestPermissionsAsync();
            setGranted(r.granted);
            if (!r.granted) toast.error('Open phone settings to allow notifications.');
          }}
        />
      ) : null}

      {Platform.OS === 'android' ? (
        <>
          <Step
            n={2}
            title="Allow exact alarms"
            body="On Android 13 and newer, allow “Alarms & reminders” so doses fire at the exact minute."
          />
          <Button
            title="Open alarm settings"
            variant="secondary"
            fullWidth
            onPress={() =>
              void open('android.settings.REQUEST_SCHEDULE_EXACT_ALARM', { data: `package:${PKG}` })
            }
          />

          <Step
            n={3}
            title="Turn off battery optimisation"
            body="Set this app to “Unrestricted” (or choose “Don’t optimise”) so the phone does not delay reminders."
          />
          <Button
            title="Open battery settings"
            variant="secondary"
            fullWidth
            onPress={() => void open('android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS')}
          />
        </>
      ) : null}

      <Button
        title="Open app settings"
        variant="ghost"
        fullWidth
        onPress={() => void Linking.openSettings()}
      />
    </Screen>
  );
}
