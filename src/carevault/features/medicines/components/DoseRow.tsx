import { Apple, Check, Clock, Moon, SkipForward } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import type { DoseStatus, Medicine } from '@cv/db/schema';

import { foodText } from '../dosePlan';

interface Props {
  medicine: Medicine;
  status: DoseStatus;
  onTaken: () => void;
  onUndo: () => void;
  onMore: () => void;
}

const STATUS_TEXT: Partial<Record<DoseStatus, string>> = {
  taken: 'Taken',
  skipped: 'Skipped',
  missed: 'Missed',
  snoozed: 'Snoozed',
};

/** One dose in the Today view with a big Taken button; long-press for Skip / Snooze. */
export function DoseRow({ medicine: m, status, onTaken, onUndo, onMore }: Props) {
  const done = status === 'taken';
  const food = foodText(m.foodTiming);
  return (
    <Pressable
      accessibilityLabel={`${m.name}. ${STATUS_TEXT[status] ?? 'Not taken yet'}`}
      onLongPress={onMore}
      className="min-h-20 flex-row items-center gap-3 rounded-card border border-neutral-200 bg-white px-4 py-3 dark:border-neutral-800 dark:bg-neutral-900"
    >
      <View className="flex-1 gap-0.5">
        <Text
          className={`text-lg font-semibold ${done ? 'text-neutral-400 line-through' : 'text-neutral-900 dark:text-neutral-50'}`}
        >
          {m.name}
        </Text>
        <Text className="text-base text-neutral-600 dark:text-neutral-400">
          {[
            m.doseAmount ? `${m.doseAmount} ${m.form === 'tablet' ? 'tablet' : ''}`.trim() : null,
            m.strength,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
        {food ? (
          <View className="flex-row items-center gap-1">
            <Apple size={16} color="#6B7280" />
            <Text className="text-sm text-neutral-500 dark:text-neutral-400">{food}</Text>
          </View>
        ) : null}
        {status === 'missed' || status === 'skipped' || status === 'snoozed' ? (
          <View className="flex-row items-center gap-1">
            {status === 'snoozed' ? (
              <Clock size={16} color="#B45309" />
            ) : status === 'skipped' ? (
              <SkipForward size={16} color="#6B7280" />
            ) : (
              <Moon size={16} color="#DC2626" />
            )}
            <Text className="text-sm text-neutral-500">{STATUS_TEXT[status]}</Text>
          </View>
        ) : null}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={done ? `Undo taken for ${m.name}` : `Mark ${m.name} as taken`}
        onPress={done ? onUndo : onTaken}
        className={`min-h-14 min-w-28 flex-row items-center justify-center gap-2 rounded-full px-5 ${done ? 'bg-neutral-200 dark:bg-neutral-700' : 'bg-accent active:bg-accent-dark'}`}
      >
        <Check size={22} color={done ? '#525252' : '#FFFFFF'} />
        <Text
          className={`text-lg font-bold ${done ? 'text-neutral-700 dark:text-neutral-200' : 'text-white'}`}
        >
          {done ? 'Done' : 'Taken'}
        </Text>
      </Pressable>
    </Pressable>
  );
}
