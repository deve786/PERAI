import { useRouter } from 'expo-router';
import { Activity, Plus } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { Button, Card, EmptyState, Screen } from '@cv/components/ui';
import { VITAL_TYPES } from '@cv/db/schema';
import { useDbQuery } from '@cv/db/useDbQuery';
import { useCurrentProfile } from '@cv/features/profiles/hooks';
import { VitalQuickAdd } from '@cv/features/vitals/components/VitalQuickAdd';
import { formatVital, VITAL_META } from '@cv/features/vitals/model';
import { getUnitPrefs, latestVitals } from '@cv/features/vitals/queries';
import { formatDisplayDate } from '@cv/lib/dates';

export default function VitalsHome() {
  const router = useRouter();
  const profile = useCurrentProfile();
  const pid = profile?.id ?? '';
  const latest = useDbQuery((db) => latestVitals(db, pid), [pid]);
  const units = useDbQuery((db) => getUnitPrefs(db), []);
  const [adding, setAdding] = useState(false);
  const types = VITAL_TYPES.filter((t) => t !== 'height');
  const any = Object.keys(latest.data ?? {}).length > 0;

  return (
    <Screen noTopInset>
      <Button title="Add a reading" icon={Plus} fullWidth onPress={() => setAdding(true)} />
      {!any ? (
        <EmptyState
          icon={Activity}
          title="No readings yet"
          body="Log your BP, sugar, weight and more. It takes a few seconds."
        />
      ) : null}
      <View className="flex-row flex-wrap gap-3">
        {types.map((t) => {
          const v = latest.data?.[t];
          return (
            <View key={t} style={{ width: '48%' }}>
              <Card
                onPress={() => router.push({ pathname: '/carevault/vitals/[type]', params: { type: t } })}
                className="gap-1"
                accessibilityLabel={`${VITAL_META[t].label}${v && units.data ? `, latest ${formatVital(t, v.value1, v.value2, units.data)}` : ', no readings'}`}
              >
                <Text className="text-base font-semibold text-neutral-900 dark:text-neutral-50">
                  {VITAL_META[t].label}
                </Text>
                {v && units.data ? (
                  <>
                    <Text className="text-xl font-bold text-neutral-900 dark:text-neutral-50">
                      {formatVital(t, v.value1, v.value2, units.data)}
                    </Text>
                    <Text className="text-xs text-neutral-500">
                      {formatDisplayDate(v.measuredAt.slice(0, 10))}
                    </Text>
                  </>
                ) : (
                  <Text className="text-sm text-neutral-500">No readings</Text>
                )}
              </Card>
            </View>
          );
        })}
      </View>
      {pid ? (
        <VitalQuickAdd visible={adding} onClose={() => setAdding(false)} profileId={pid} />
      ) : null}
    </Screen>
  );
}
