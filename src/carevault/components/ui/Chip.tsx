import type { LucideIcon } from 'lucide-react-native';
import { Pressable } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { useThemeColors } from './theme';

interface ChipProps {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: LucideIcon;
  /** Show a smaller, non-interactive tag-style chip. */
  small?: boolean;
  accessibilityLabel?: string;
}

export function Chip({
  label,
  selected = false,
  onPress,
  icon: Icon,
  small,
  accessibilityLabel,
}: ChipProps) {
  const colors = useThemeColors();
  const size = small ? 'min-h-8 px-3' : 'min-h-10 px-4';
  const tone = selected
    ? 'border-accent bg-accent'
    : 'border-neutral-300 bg-transparent dark:border-neutral-700';

  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected }}
      disabled={!onPress}
      onPress={onPress}
      hitSlop={4}
      className={`flex-row items-center justify-center gap-1.5 self-start rounded-full border ${size} ${tone}`}
    >
      {Icon ? <Icon size={16} color={selected ? '#FFFFFF' : colors.muted} /> : null}
      <Text
        className={`${small ? 'text-sm' : 'text-base'} ${
          selected ? 'font-semibold text-white' : 'text-neutral-800 dark:text-neutral-200'
        }`}
      >
        {label}
      </Text>
    </Pressable>
  );
}
