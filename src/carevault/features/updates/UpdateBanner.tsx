import * as Updates from 'expo-updates';
import { Download } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppStore } from '@cv/store/app';
import { toast } from '@cv/store/toast';

/** Don't ask the update server more than once per this long. */
const CHECK_EVERY_MS = 3 * 60 * 60 * 1000;

/**
 * The app's own "new version" banner. It only tells the user an update exists; nothing is
 * downloaded or restarted until they tap "Update". Mount once in the root layout.
 */
export function UpdateBanner() {
  const insets = useSafeAreaInsets();
  const unlocked = useAppStore((s) => s.onboardingDone && !s.locked && !s.needsPin);
  const { isUpdateAvailable, isUpdatePending } = Updates.useUpdates();
  const [dismissed, setDismissed] = useState(false);
  const [busy, setBusy] = useState(false);
  const lastCheck = useRef(0);

  const check = useCallback(async () => {
    if (__DEV__ || !Updates.isEnabled) return;
    if (Date.now() - lastCheck.current < CHECK_EVERY_MS) return;
    lastCheck.current = Date.now();
    try {
      await Updates.checkForUpdateAsync();
    } catch {
      // Offline or server unreachable: try again at the next app open.
      lastCheck.current = 0;
    }
  }, []);

  useEffect(() => {
    if (!unlocked) return;
    void check();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void check();
    });
    return () => sub.remove();
  }, [unlocked, check]);

  const install = async () => {
    setBusy(true);
    try {
      if (!isUpdatePending) await Updates.fetchUpdateAsync();
      await Updates.reloadAsync();
    } catch {
      toast.error('Could not download the update. Check your connection and try again.');
      setBusy(false);
    }
  };

  if (!unlocked || dismissed || !(isUpdateAvailable || isUpdatePending)) return null;

  return (
    <View
      pointerEvents="box-none"
      className="absolute inset-x-0 top-0 items-center px-3"
      style={{ paddingTop: insets.top + 6 }}
    >
      <Animated.View
        entering={FadeInUp.duration(200)}
        exiting={FadeOutUp.duration(150)}
        accessibilityLiveRegion="polite"
        // Plain styles: className is not applied to a Reanimated view.
        style={{
          width: '100%',
          maxWidth: 480,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          paddingHorizontal: 16,
          paddingVertical: 8,
          borderRadius: 14,
          backgroundColor: '#0F766E',
          elevation: 6,
        }}
      >
        <Download size={22} color="#FFFFFF" />
        <View className="flex-1">
          <Text className="text-base font-semibold text-white">New version available</Text>
          <Text className="text-sm text-teal-100">Update to get the latest fixes.</Text>
        </View>
        {busy ? (
          <ActivityIndicator color="#FFFFFF" />
        ) : (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Dismiss update banner"
              className="min-h-12 justify-center px-1"
              onPress={() => setDismissed(true)}
            >
              <Text className="text-base text-teal-100">Later</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              className="min-h-10 justify-center rounded-full bg-white px-4"
              onPress={() => void install()}
            >
              <Text className="text-base font-semibold text-teal-800">Update</Text>
            </Pressable>
          </>
        )}
      </Animated.View>
    </View>
  );
}
