import { Building2, CalendarDays, Stethoscope } from 'lucide-react-native';
import { View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { Chip } from '@cv/components/ui';
import type { Doctor, Hospital, Visit } from '@cv/db/schema';
import { VISIT_TYPE_LABEL } from '@cv/lib/docTypes';
import { daysLeftLabel, daysUntil, formatDisplayDate } from '@cv/lib/dates';

import { OpNumberCard } from '../OpNumberCard';

interface Props {
  visit: Visit;
  hospital: Hospital | null;
  doctor: Doctor | null;
}

/** Top card: who, where, when, plus the follow-up date and the OP number at a glance. */
export function VisitHero({ visit: v, hospital, doctor }: Props) {
  const followDays = v.followUpDate ? daysUntil(v.followUpDate) : null;
  const soon = followDays !== null && followDays >= 0 && followDays <= 7;
  return (
    <View className="gap-3">
      <View className="gap-2 rounded-card border border-accent bg-accent-soft p-4 dark:border-neutral-700 dark:bg-neutral-900">
        <View className="flex-row items-start gap-3">
          <View className="h-11 w-11 items-center justify-center rounded-full bg-white dark:bg-neutral-800">
            <Building2 size={22} color="#0F9D8A" />
          </View>
          <View className="flex-1">
            <Text
              accessibilityRole="header"
              className="text-xl font-bold text-neutral-900 dark:text-neutral-50"
            >
              {hospital?.name ?? 'Visit'}
            </Text>
            {hospital?.place ? (
              <Text className="text-sm text-neutral-600 dark:text-neutral-400">
                {hospital.place}
              </Text>
            ) : null}
          </View>
        </View>

        {doctor || v.department ? (
          <View className="flex-row items-center gap-2">
            <Stethoscope size={18} color="#0F9D8A" />
            <Text className="flex-1 text-base text-neutral-800 dark:text-neutral-200">
              {[doctor?.name, v.department].filter(Boolean).join(' · ')}
            </Text>
          </View>
        ) : null}

        <View className="flex-row flex-wrap items-center gap-2">
          <View className="flex-row items-center gap-2">
            <CalendarDays size={18} color="#0F9D8A" />
            <Text className="text-base font-medium text-neutral-800 dark:text-neutral-200">
              {formatDisplayDate(v.visitDate)}
            </Text>
          </View>
          <Chip label={VISIT_TYPE_LABEL[v.visitType]} small selected />
          {v.followUpDate && followDays !== null ? (
            <View
              className={`rounded-full px-3 py-1 ${soon ? 'bg-amber-200 dark:bg-amber-900' : 'bg-white dark:bg-neutral-800'}`}
              accessibilityLabel={`Follow-up ${formatDisplayDate(v.followUpDate)}, ${daysLeftLabel(followDays)}`}
            >
              <Text className="text-sm font-medium text-neutral-800 dark:text-neutral-100">
                Follow-up · {daysLeftLabel(followDays)}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
      {v.opNumber ? <OpNumberCard opNumber={v.opNumber} /> : null}
    </View>
  );
}
