import { View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { formatRupees } from '@cv/lib/money';

interface BarListProps {
  items: { key: string; label: string; total: number }[];
  /** Highlight the last bar (current month). */
  emphasizeLast?: boolean;
  emptyText?: string;
}

/** Lightweight horizontal bar list: label, proportional bar, ₹ amount. */
export function BarList({
  items,
  emphasizeLast,
  emptyText = 'No expenses recorded.',
}: BarListProps) {
  const max = Math.max(1, ...items.map((i) => i.total));
  if (items.length === 0 || items.every((i) => i.total === 0)) {
    return <Text className="py-2 text-base text-neutral-500">{emptyText}</Text>;
  }
  return (
    <View className="gap-2.5">
      {items.map((item, idx) => {
        const last = idx === items.length - 1;
        return (
          <View
            key={item.key}
            accessible
            accessibilityLabel={`${item.label}: ${formatRupees(item.total)}`}
            className="gap-1"
          >
            <View className="flex-row justify-between">
              <Text
                className="flex-1 text-sm text-neutral-700 dark:text-neutral-300"
                numberOfLines={1}
              >
                {item.label}
              </Text>
              <Text className="text-sm font-medium text-neutral-900 dark:text-neutral-50">
                {formatRupees(item.total)}
              </Text>
            </View>
            <View className="h-2.5 overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800">
              <View
                className={`h-full rounded-full ${emphasizeLast && last ? 'bg-accent' : 'bg-teal-300 dark:bg-teal-700'}`}
                style={{ width: `${Math.max(item.total > 0 ? 2 : 0, (item.total / max) * 100)}%` }}
              />
            </View>
          </View>
        );
      })}
    </View>
  );
}
