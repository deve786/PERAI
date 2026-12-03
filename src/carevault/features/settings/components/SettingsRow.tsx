import { ChevronRight, type LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { useThemeColors } from '@cv/components/ui';

interface SettingsSectionProps {
  title: string;
  children: ReactNode;
}

export function SettingsSection({ title, children }: SettingsSectionProps) {
  return (
    <View className="gap-2">
      <Text
        accessibilityRole="header"
        className="px-1 text-sm font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400"
      >
        {title}
      </Text>
      <View className="overflow-hidden rounded-card border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
        {children}
      </View>
    </View>
  );
}

interface SettingsRowProps {
  icon?: LucideIcon;
  /** Custom leading element (e.g. a profile avatar); replaces the icon. */
  leading?: ReactNode;
  label: string;
  /** Secondary text under the label. */
  detail?: string;
  /** Current value shown on the right (for pickers). */
  value?: string;
  onPress?: () => void;
  /** Custom right-hand control such as a Switch (makes the row non-pressable). */
  right?: ReactNode;
  destructive?: boolean;
}

export function SettingsRow({
  icon: Icon,
  leading,
  label,
  detail,
  value,
  onPress,
  right,
  destructive,
}: SettingsRowProps) {
  const colors = useThemeColors();
  const content = (
    <View className="min-h-14 flex-row items-center gap-3 px-4 py-2">
      {leading ?? null}
      {!leading && Icon ? (
        <Icon size={22} color={destructive ? colors.danger : colors.accent} />
      ) : null}
      <View className="flex-1">
        <Text
          className={`text-base ${
            destructive ? 'text-red-600 dark:text-red-400' : 'text-neutral-900 dark:text-neutral-50'
          }`}
        >
          {label}
        </Text>
        {detail ? (
          <Text className="text-sm text-neutral-500 dark:text-neutral-400">{detail}</Text>
        ) : null}
      </View>
      {value ? (
        <Text className="text-base text-neutral-500 dark:text-neutral-400">{value}</Text>
      ) : null}
      {right ?? (onPress ? <ChevronRight size={20} color={colors.muted} /> : null)}
    </View>
  );

  if (!onPress || right) {
    return <View className="border-b border-neutral-100 dark:border-neutral-800">{content}</View>;
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={value ? `${label}: ${value}` : label}
      onPress={onPress}
      className="border-b border-neutral-100 active:bg-neutral-50 dark:border-neutral-800 dark:active:bg-neutral-800"
    >
      {content}
    </Pressable>
  );
}
