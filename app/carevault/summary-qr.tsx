import * as Brightness from 'expo-brightness';
import { useEffect } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';
import QRCode from 'react-native-qrcode-svg';

import { useDbQuery } from '@cv/db/useDbQuery';
import { useCurrentProfile } from '@cv/features/profiles/hooks';
import { loadSummaryData } from '@cv/features/summary/data';
import { buildQrText, DEFAULT_SUMMARY_OPTIONS } from '@cv/features/summary/model';

/** Full-screen QR with the essentials as plain text — readable by any phone camera, no internet. */
export default function SummaryQr() {
  const { width } = useWindowDimensions();
  const profile = useCurrentProfile();
  const q = useDbQuery(
    (d) =>
      profile
        ? loadSummaryData(d, profile.id, DEFAULT_SUMMARY_OPTIONS, { notes: '', questions: [] })
        : Promise.resolve(null),
    [profile?.id],
  );

  useEffect(() => {
    let previous: number | null = null;
    void (async () => {
      try {
        previous = await Brightness.getBrightnessAsync();
        await Brightness.setBrightnessAsync(1);
      } catch {
        // brightness control not available
      }
    })();
    return () => {
      if (previous !== null) void Brightness.setBrightnessAsync(previous).catch(() => undefined);
    };
  }, []);

  const text = q.data ? buildQrText(q.data) : '';
  return (
    <View className="flex-1 items-center justify-center gap-4 bg-white p-6">
      {text ? <QRCode value={text} size={Math.min(width - 48, 360)} ecl="M" /> : null}
      <Text className="text-center text-base text-neutral-800">
        Scan with any phone camera. Contains name, age, blood group, allergies, conditions and
        current medicines. No internet needed.
      </Text>
    </View>
  );
}
