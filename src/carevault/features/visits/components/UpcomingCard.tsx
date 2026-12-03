import { CalendarClock } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { Card, useThemeColors } from '@cv/components/ui';
import { daysLeftLabel, daysUntil, formatDisplayDate } from '@cv/lib/dates';

import type { VisitListItem } from '../types';

interface Props {
  items: VisitListItem[];
  onOpen: (visitId: string) => void;
}

/** Next follow-ups within 30 days: date, hospital, doctor, days left. */
export function UpcomingCard({ items, onOpen }: Props) {
  const colors = useThemeColors();
  if (items.length === 0) return null;
  return (
    <Card className="gap-1">
      <View className="mb-1 flex-row items-center gap-2">
        <CalendarClock size={20} color={colors.accent} />
        <Text
          accessibilityRole="header"
          className="text-base font-semibold text-neutral-900 dark:text-neutral-50"
        >
          Upcoming follow-ups
        </Text>
      </View>
      {items.slice(0, 3).map((v) => {
        const days = v.followUpDate ? daysUntil(v.followUpDate) : null;
        return (
          <Pressable
            key={v.id}
            accessibilityRole="button"
            accessibilityLabel={`Follow-up ${formatDisplayDate(v.followUpDate)} at ${v.hospitalName ?? 'hospital'}`}
            onPress={() => onOpen(v.id)}
            className="min-h-14 flex-row items-center justify-between gap-3 border-t border-neutral-100 py-2 first:border-t-0 dark:border-neutral-800"
          >
            <View className="flex-1">
              <Text
                className="text-base font-medium text-neutral-900 dark:text-neutral-50"
                numberOfLines={1}
              >
                {formatDisplayDate(v.followUpDate)} · {v.hospitalName ?? 'Hospital'}
              </Text>
              <Text className="text-sm text-neutral-600 dark:text-neutral-400" numberOfLines={1}>
                {v.doctorName ?? v.department ?? 'Follow-up visit'}
              </Text>
            </View>
            {days !== null ? (
              <Text className="rounded-full bg-accent-soft px-3 py-1 text-sm font-semibold text-accent dark:bg-teal-950">
                {daysLeftLabel(days)}
              </Text>
            ) : null}
          </Pressable>
        );
      })}
    </Card>
  );
}
