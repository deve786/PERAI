import '@cv/global.css';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { colorScheme } from 'nativewind';
import { useEffect } from 'react';
import { Appearance } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { ToastHost } from '@cv/components/ui';
import { DbProvider } from '@cv/db/DbProvider';
import { AppGate } from '@cv/features/security/AppGate';
import { configureNotificationHandler } from '@cv/features/reminders/notifications';
import { NotificationRouter } from '@cv/features/reminders/NotificationRouter';
import { DoseActionHandler } from '@cv/features/medicines/DoseActionHandler';
import { CloudBackupRunner } from '@cv/features/cloud/CloudBackupRunner';
import { AiJobRunner } from '@cv/features/ai/AiJobRunner';
import { UpdateBanner } from '@cv/features/updates/UpdateBanner';
import { AppLockController } from '@cv/features/security/AppLockController';
import { hasPin } from '@cv/features/security/pin';
import { useAppStore } from '@cv/store/app';
import { useTheme } from '@/ThemeContext';
import { FONTS } from '@/theme';

configureNotificationHandler();

/** Native header for pushed detail screens (tabs/lock/onboarding hide it). */

function RootStack() {
  const { colors } = useTheme();
  // Same header as the rest of PERAI: paper ground, ink title in Plex.
  const detailHeader = {
    headerShown: true,
    headerShadowVisible: false,
    headerStyle: { backgroundColor: colors.paper },
    headerTintColor: colors.ink,
    headerTitleStyle: { fontFamily: FONTS.sansSemi, color: colors.ink },
  } as const;

  const onboardingDone = useAppStore((s) => s.onboardingDone);
  const locked = useAppStore((s) => s.locked);
  const needsPin = useAppStore((s) => s.needsPin);
  const unlocked = onboardingDone && !locked && !needsPin;

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.paper } }}>
      <Stack.Protected guard={!onboardingDone}>
        <Stack.Screen name="(onboarding)" />
      </Stack.Protected>
      <Stack.Protected guard={onboardingDone && needsPin}>
        <Stack.Screen name="set-pin" />
      </Stack.Protected>
      <Stack.Protected guard={onboardingDone && locked && !needsPin}>
        <Stack.Screen name="lock" options={{ animation: 'fade' }} />
      </Stack.Protected>
      <Stack.Protected guard={unlocked}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="ui-kit" />
        <Stack.Screen name="search" options={{ ...detailHeader, title: 'Search' }} />
        <Stack.Screen name="medicine/new" options={{ ...detailHeader, title: 'Add medicine' }} />
        <Stack.Screen name="medicine/[id]" options={{ ...detailHeader, title: 'Medicine' }} />
        <Stack.Screen name="voice/new" options={{ ...detailHeader, title: 'Record voice note' }} />
        <Stack.Screen
          name="voice/review"
          options={{ ...detailHeader, title: 'From the voice note' }}
        />
        <Stack.Screen
          name="assistant/index"
          options={{ ...detailHeader, title: 'Ask about my records' }}
        />
        <Stack.Screen
          name="assistant/[threadId]"
          options={{ ...detailHeader, title: 'Assistant' }}
        />
        <Stack.Screen
          name="prep/[visitId]"
          options={{ ...detailHeader, title: 'Prepare for the visit' }}
        />
        <Stack.Screen name="symptoms" options={{ ...detailHeader, title: 'Symptoms' }} />
        <Stack.Screen name="summary" options={{ ...detailHeader, title: 'Doctor summary' }} />
        <Stack.Screen name="summary-qr" options={{ ...detailHeader, title: 'Summary QR' }} />
        <Stack.Screen name="dashboard" options={{ ...detailHeader, title: 'Health dashboard' }} />
        <Stack.Screen name="vitals/index" options={{ ...detailHeader, title: 'Vitals' }} />
        <Stack.Screen name="vitals/[type]" options={{ ...detailHeader, title: 'Vitals' }} />
        <Stack.Screen name="labs/index" options={{ ...detailHeader, title: 'Lab trends' }} />
        <Stack.Screen name="labs/[code]" options={{ ...detailHeader, title: 'Lab test' }} />
        <Stack.Screen name="labs/new" options={{ ...detailHeader, title: 'Add lab value' }} />
        <Stack.Screen
          name="battery-guide"
          options={{ ...detailHeader, title: 'Reliable reminders' }}
        />
        <Stack.Screen name="hospital/[id]" options={detailHeader} />
        <Stack.Screen name="doctor/[id]" options={detailHeader} />
        <Stack.Screen name="visit/new" options={{ ...detailHeader, title: 'New visit' }} />
        <Stack.Screen name="visit/[id]" options={detailHeader} />
        <Stack.Screen name="visit/[id]/edit" options={{ ...detailHeader, title: 'Edit visit' }} />
        <Stack.Screen name="document/[id]" options={{ headerShown: true }} />
        <Stack.Screen
          name="scan"
          options={{ headerShown: false, animation: 'slide_from_bottom' }}
        />
        <Stack.Screen name="backup" options={{ ...detailHeader, title: 'Health records file' }} />
        <Stack.Screen
          name="profile/new"
          options={{ ...detailHeader, title: 'Add family member' }}
        />
        <Stack.Screen name="profile/[id]" options={detailHeader} />
        <Stack.Screen name="cloud-backup" options={{ ...detailHeader, title: 'Cloud backup' }} />
        <Stack.Screen
          name="cloud-restore"
          options={{ ...detailHeader, title: 'Restore from cloud' }}
        />
        <Stack.Screen name="remove-pin" options={detailHeader} />
        <Stack.Screen name="change-pin" options={detailHeader} />
        <Stack.Screen
          name="ai-settings"
          options={{ ...detailHeader, title: 'Smart reading (AI)' }}
        />
        <Stack.Screen name="spending" options={{ ...detailHeader, title: 'Spending' }} />
      </Stack.Protected>
    </Stack>
  );
}

/** Leaving the health section locks it again, so PERAI screens never leave it open. */
function useLockOnLeave() {
  useEffect(
    () => () => {
      hasPin().then((pin) => pin && useAppStore.getState().setLocked(true));
      // CareVault's theme setting is app-wide in React Native; hand it back to PERAI.
      Appearance.setColorScheme('unspecified');
    },
    [],
  );
}

/** CareVault follows PERAI's light/dark setting rather than keeping its own. */
function useFollowPeraiTheme() {
  const { scheme } = useTheme();
  useEffect(() => {
    colorScheme.set(scheme);
  }, [scheme]);
  return scheme;
}

export default function CareVaultLayout() {
  const scheme = useFollowPeraiTheme();
  useLockOnLeave();
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider value={scheme === 'dark' ? DarkTheme : DefaultTheme}>
        <DbProvider>
          <AppGate>
            <StatusBar style="auto" />
            <RootStack />
            <NotificationRouter />
            <AiJobRunner />
            <CloudBackupRunner />
            <DoseActionHandler />
            <UpdateBanner />
            <ToastHost />
            <AppLockController />
          </AppGate>
        </DbProvider>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}
