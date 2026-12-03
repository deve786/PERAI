import { allowScreenCaptureAsync, preventScreenCaptureAsync } from 'expo-screen-capture';
import { useEffect } from 'react';

import { useAppStore } from '@cv/store/app';

const KEY = 'mhl-secure-screen';

/**
 * Blocks screenshots / screen recording while the calling screen is mounted
 * (Android FLAG_SECURE, iOS capture prevention) when the setting is on (default ON).
 */
export function useScreenSecurity(): void {
  const block = useAppStore((s) => s.blockScreenshots);
  useEffect(() => {
    if (!block) return;
    void preventScreenCaptureAsync(KEY);
    return () => {
      void allowScreenCaptureAsync(KEY);
    };
  }, [block]);
}
