import { Phone } from 'lucide-react-native';
import { Linking, Pressable, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { Card, useThemeColors } from '@cv/components/ui';
import { formatDisplayDate } from '@cv/lib/dates';
import { formatRupees } from '@cv/lib/money';
import { strings } from '@cv/lib/strings';

import type { HospitalSummary } from '../queries';

export function HospitalCard({
  hospital,
  onPress,
}: {
  hospital: HospitalSummary;
  onPress: () => void;
}) {
  const colors = useThemeColors();
  return (
    <Card
      onPress={onPress}
      accessibilityLabel={`${hospital.name}, ${hospital.place ?? ''}`}
      className="gap-2"
    >
      <View className="flex-row items-start justify-between gap-3">
        <View className="flex-1">
          <Text className="text-lg font-semibold text-neutral-900 dark:text-neutral-50">
            {hospital.name}
          </Text>
          {hospital.place ? (
            <Text className="text-base text-neutral-600 dark:text-neutral-400">
              {hospital.place}
            </Text>
          ) : null}
        </View>
        {hospital.phone ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Call ${hospital.name}`}
            onPress={() => void Linking.openURL(`tel:${hospital.phone}`)}
            className="h-12 w-12 items-center justify-center rounded-full bg-accent-soft dark:bg-neutral-800"
          >
            <Phone size={22} color={colors.accent} />
          </Pressable>
        ) : null}
      </View>
      {hospital.opTimings ? (
        <Text className="text-sm text-neutral-600 dark:text-neutral-400">{hospital.opTimings}</Text>
      ) : null}
      {hospital.opFee ? (
        <Text className="text-sm text-neutral-600 dark:text-neutral-400">
          OP fee {formatRupees(hospital.opFee)}
        </Text>
      ) : null}
      <View className="mt-1 flex-row flex-wrap items-center gap-x-4 gap-y-1">
        {hospital.latestOpNumber ? (
          <Text className="text-sm text-neutral-600 dark:text-neutral-400">
            {strings.directory.latestOp}{' '}
            <Text className="font-mono font-semibold text-neutral-900 dark:text-neutral-50">
              {hospital.latestOpNumber}
            </Text>
          </Text>
        ) : null}
        {hospital.lastVisitDate ? (
          <Text className="text-sm text-neutral-600 dark:text-neutral-400">
            {strings.directory.lastVisit} {formatDisplayDate(hospital.lastVisitDate)}
          </Text>
        ) : null}
        <Text className="text-sm text-neutral-600 dark:text-neutral-400">
          {strings.directory.visits(hospital.visitCount)}
        </Text>
      </View>
    </Card>
  );
}
