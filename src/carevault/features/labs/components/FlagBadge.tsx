import { View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import type { LabFlag } from '@cv/db/schema';

export const FLAG_COLOR: Record<LabFlag, string> = {
  low: '#2563EB',
  normal: '#16A34A',
  high: '#DC2626',
  abnormal: '#DC2626',
  unknown: '#6B7280',
};

const FLAG_LABEL: Record<LabFlag, string> = {
  low: 'Low',
  normal: 'In range',
  high: 'High',
  abnormal: 'Abnormal',
  unknown: 'No range',
};

export function FlagBadge({ flag }: { flag: LabFlag }) {
  return (
    <View className="flex-row items-center gap-1.5">
      <View className="h-3 w-3 rounded-full" style={{ backgroundColor: FLAG_COLOR[flag] }} />
      <Text className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
        {FLAG_LABEL[flag]}
      </Text>
    </View>
  );
}

export const OUTSIDE_NOTE = 'Outside the reference range on this report.';
