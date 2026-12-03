import type { LucideIcon } from 'lucide-react-native';
import { View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { Button } from './Button';
import { useThemeColors } from './theme';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  body?: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({ icon: Icon, title, body, actionLabel, onAction }: EmptyStateProps) {
  const colors = useThemeColors();
  return (
    <View className="items-center gap-3 px-8 py-12">
      <View className="h-20 w-20 items-center justify-center rounded-full bg-accent-soft dark:bg-neutral-800">
        <Icon size={36} color={colors.accent} />
      </View>
      <Text
        accessibilityRole="header"
        className="text-center text-xl font-semibold text-neutral-900 dark:text-neutral-50"
      >
        {title}
      </Text>
      {body ? (
        <Text className="text-center text-base text-neutral-600 dark:text-neutral-400">{body}</Text>
      ) : null}
      {actionLabel && onAction ? (
        <View className="mt-2">
          <Button title={actionLabel} onPress={onAction} />
        </View>
      ) : null}
    </View>
  );
}
