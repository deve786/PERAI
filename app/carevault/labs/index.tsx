import { useRouter } from 'expo-router';
import { FlaskConical, Plus } from 'lucide-react-native';
import { View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { Button, Card, EmptyState, Screen } from '@cv/components/ui';
import { useDbQuery } from '@cv/db/useDbQuery';
import { FlagBadge, FLAG_COLOR } from '@cv/features/labs/components/FlagBadge';
import { Sparkline } from '@cv/features/labs/components/Sparkline';
import { listTrackedTests } from '@cv/features/labs/queries';
import { useCurrentProfile } from '@cv/features/profiles/hooks';
import { formatDisplayDate } from '@cv/lib/dates';

export default function LabTrends() {
  const router = useRouter();
  const profile = useCurrentProfile();
  const tests = useDbQuery((db) => listTrackedTests(db, profile?.id ?? ''), [profile?.id]);
  const items = tests.data ?? [];
  return (
    <Screen noTopInset>
      <Button
        title="Vitals (BP, sugar, weight…)"
        variant="secondary"
        fullWidth
        onPress={() => router.push('/carevault/vitals')}
      />
      <Button
        title="Add lab value"
        icon={Plus}
        variant="secondary"
        fullWidth
        onPress={() => router.push('/carevault/labs/new')}
      />
      {items.length === 0 ? (
        <EmptyState
          icon={FlaskConical}
          title="No lab values yet"
          body="Scan a lab report, or add a value by hand."
        />
      ) : (
        <View className="flex-row flex-wrap gap-3">
          {items.map((t) => (
            <View key={t.key} style={{ width: '48%' }}>
              <Card
                onPress={() => router.push({ pathname: '/carevault/labs/[code]', params: { code: t.key } })}
                className="gap-1"
              >
                <Text className="text-base font-semibold text-neutral-900 dark:text-neutral-50">
                  {t.name}
                </Text>
                <Text className="text-2xl font-bold text-neutral-900 dark:text-neutral-50">
                  {t.latest.valueNumeric ?? t.latest.valueText}
                  <Text className="text-sm font-normal text-neutral-500"> {t.unit ?? ''}</Text>
                </Text>
                <Text className="text-xs text-neutral-500">
                  {formatDisplayDate(t.latest.testedOn)}
                </Text>
                <FlagBadge flag={t.latest.flag} />
                <Sparkline values={t.spark} color={FLAG_COLOR[t.latest.flag]} />
              </Card>
            </View>
          ))}
        </View>
      )}
    </Screen>
  );
}
