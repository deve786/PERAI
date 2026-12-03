import { useRouter } from 'expo-router';
import { PackagePlus } from 'lucide-react-native';
import { View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { Card } from '@cv/components/ui';
import { useDbQuery } from '@cv/db/useDbQuery';

import { listRefillsNeeded } from '../queries';

/** Home card: "Refills needed (2)" with the medicines that are about to run out. */
export function RefillCard({ profileId }: { profileId: string }) {
  const router = useRouter();
  const q = useDbQuery((db) => listRefillsNeeded(db, profileId), [profileId]);
  const items = q.data ?? [];
  if (items.length === 0) return null;
  return (
    <Card onPress={() => router.push('/carevault/(tabs)/medicines')} className="gap-1">
      <View className="flex-row items-center gap-2">
        <PackagePlus size={22} color="#DC2626" />
        <Text className="text-base font-semibold text-neutral-900 dark:text-neutral-50">
          Refills needed ({items.length})
        </Text>
      </View>
      {items.slice(0, 3).map((i) => (
        <Text key={i.medicine.id} className="text-sm text-neutral-600 dark:text-neutral-400">
          {i.medicine.name} — {i.daysLeft} day{i.daysLeft === 1 ? '' : 's'} left
        </Text>
      ))}
    </Card>
  );
}
