import { CalendarClock } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { useThemeColors } from '@cv/components/ui';
import type { DocumentType } from '@cv/db/schema';
import { daysUntil, formatDisplayDate } from '@cv/lib/dates';
import { DOC_TYPE_META, VISIT_TYPE_LABEL } from '@cv/lib/docTypes';

import type { VisitListItem } from '../types';

interface VisitRowProps {
  visit: VisitListItem;
  onPress: () => void;
  /** Optional highlighted snippet (search results). */
  snippet?: string;
}

const DOC_ORDER: DocumentType[] = [
  'op_ticket',
  'prescription',
  'lab_report',
  'bill',
  'scan_report',
  'discharge_summary',
  'other',
];

export function VisitRow({ visit, onPress, snippet }: VisitRowProps) {
  const colors = useThemeColors();
  const days = visit.followUpDate ? daysUntil(visit.followUpDate) : null;
  const subtitle = [visit.doctorName, visit.department].filter(Boolean).join(' · ');
  const summary = [
    formatDisplayDate(visit.visitDate),
    visit.hospitalName ?? 'No hospital',
    subtitle,
    visit.opNumber ? `OP ${visit.opNumber}` : '',
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={summary}
      onPress={onPress}
      className="min-h-16 gap-1.5 rounded-card border border-neutral-200 bg-white p-4 active:opacity-80 dark:border-neutral-800 dark:bg-neutral-900"
    >
      <View className="flex-row items-start justify-between gap-3">
        <View className="flex-1">
          <Text
            className="text-base font-semibold text-neutral-900 dark:text-neutral-50"
            numberOfLines={1}
          >
            {visit.hospitalName ?? 'No hospital'}
          </Text>
          {subtitle ? (
            <Text className="text-sm text-neutral-600 dark:text-neutral-400" numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        <Text className="text-sm text-neutral-500 dark:text-neutral-400">
          {formatDisplayDate(visit.visitDate)}
        </Text>
      </View>

      <View className="flex-row flex-wrap items-center gap-x-3 gap-y-1">
        {visit.opNumber ? (
          <Text className="font-mono text-sm text-neutral-800 dark:text-neutral-200">
            {visit.opNumber}
          </Text>
        ) : null}
        {visit.visitType !== 'op' ? (
          <Text className="text-xs font-medium text-accent">
            {VISIT_TYPE_LABEL[visit.visitType]}
          </Text>
        ) : null}
        {DOC_ORDER.filter((t) => visit.docCounts[t]).map((t) => {
          const Icon = DOC_TYPE_META[t].icon;
          return (
            <View
              key={t}
              className="flex-row items-center gap-1"
              accessible
              accessibilityLabel={`${visit.docCounts[t]} ${DOC_TYPE_META[t].label}`}
            >
              <Icon size={16} color={colors.muted} />
              <Text className="text-sm text-neutral-600 dark:text-neutral-400">
                {visit.docCounts[t]}
              </Text>
            </View>
          );
        })}
        {days !== null && days >= 0 ? (
          <View className="flex-row items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 dark:bg-teal-950">
            <CalendarClock size={14} color={colors.accent} />
            <Text className="text-xs font-medium text-accent">
              {days === 0 ? 'Follow-up today' : `Follow-up in ${days}d`}
            </Text>
          </View>
        ) : null}
      </View>

      {snippet ? (
        <Text className="text-sm text-neutral-600 dark:text-neutral-400" numberOfLines={2}>
          {snippet}
        </Text>
      ) : null}
    </Pressable>
  );
}
