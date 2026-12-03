import * as LocalAuthentication from 'expo-local-authentication';

import { useAppStore } from '@cv/store/app';

export async function biometricsAvailable(): Promise<boolean> {
  const [hardware, enrolled] = await Promise.all([
    LocalAuthentication.hasHardwareAsync(),
    LocalAuthentication.isEnrolledAsync(),
  ]);
  return hardware && enrolled;
}

/**
 * Prompts for fingerprint/face. The system prompt backgrounds the app on Android, so
 * `authInProgress` stops the auto-lock logic from treating that as the user leaving.
 */
export async function authenticateBiometric(promptMessage: string): Promise<boolean> {
  useAppStore.getState().setAuthInProgress(true);
  try {
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage,
      cancelLabel: 'Use PIN',
      disableDeviceFallback: true,
    });
    return result.success;
  } finally {
    useAppStore.getState().setAuthInProgress(false);
  }
}
