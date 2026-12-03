import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { Card } from '@cv/components/ui';
import { formatRupees } from '@cv/lib/money';

import type { MonthSpend } from '../queries';

export function MonthSpendCard({ spend }: { spend: MonthSpend }) {
  const router = useRouter();
  const diff = spend.thisMonth - spend.lastMonth;
  return (
    <Card
      onPress={() => router.push('/carevault/spending')}
      accessibilityLabel="Healthcare spending this month"
      className="gap-1"
    >
      <Text className="text-sm text-neutral-600 dark:text-neutral-400">Spent this month</Text>
      <View className="flex-row items-end justify-between">
        <Text className="text-2xl font-bold text-neutral-900 dark:text-neutral-50">
          {formatRupees(spend.thisMonth)}
        </Text>
        <Text className="text-sm text-neutral-600 dark:text-neutral-400">
          Last month {formatRupees(spend.lastMonth)}
          {spend.lastMonth > 0 && diff !== 0 ? (diff > 0 ? ' · ▲' : ' · ▼') : ''}
        </Text>
      </View>
    </Card>
  );
}
