import { View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { Card } from '@cv/components/ui';
import { formatDisplayDate } from '@cv/lib/dates';
import { formatRupees } from '@cv/lib/money';
import { strings } from '@cv/lib/strings';

import type { DoctorSummary } from '../queries';

export function DoctorCard({ doctor, onPress }: { doctor: DoctorSummary; onPress: () => void }) {
  const sub = [doctor.department, doctor.hospitalName].filter(Boolean).join(' · ');
  return (
    <Card onPress={onPress} accessibilityLabel={`${doctor.name}, ${sub}`} className="gap-1">
      <Text className="text-lg font-semibold text-neutral-900 dark:text-neutral-50">
        {doctor.name}
      </Text>
      {sub ? <Text className="text-base text-neutral-600 dark:text-neutral-400">{sub}</Text> : null}
      {doctor.consultDays ? (
        <Text className="text-sm text-neutral-600 dark:text-neutral-400">{doctor.consultDays}</Text>
      ) : null}
      <View className="mt-1 flex-row flex-wrap gap-x-4 gap-y-1">
        {doctor.fee ? (
          <Text className="text-sm text-neutral-600 dark:text-neutral-400">
            Fee {formatRupees(doctor.fee)}
          </Text>
        ) : null}
        {doctor.lastVisitDate ? (
          <Text className="text-sm text-neutral-600 dark:text-neutral-400">
            {strings.directory.lastVisit} {formatDisplayDate(doctor.lastVisitDate)}
          </Text>
        ) : null}
        <Text className="text-sm text-neutral-600 dark:text-neutral-400">
          {strings.directory.visits(doctor.visitCount)}
        </Text>
      </View>
    </Card>
  );
}
