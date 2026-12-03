import type { LucideIcon } from 'lucide-react-native';
import { ActivityIndicator, Pressable, type PressableProps } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { useThemeColors } from './theme';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

interface ButtonProps extends Omit<PressableProps, 'children'> {
  title: string;
  variant?: Variant;
  icon?: LucideIcon;
  loading?: boolean;
  fullWidth?: boolean;
}

const container: Record<Variant, string> = {
  primary: 'bg-accent active:bg-accent-dark',
  secondary: 'border border-accent bg-transparent active:bg-accent-soft dark:active:bg-neutral-800',
  ghost: 'bg-transparent active:bg-neutral-100 dark:active:bg-neutral-800',
  danger: 'bg-red-600 active:bg-red-700',
};

const label: Record<Variant, string> = {
  primary: 'text-white',
  secondary: 'text-accent',
  ghost: 'text-neutral-800 dark:text-neutral-100',
  danger: 'text-white',
};

export function Button({
  title,
  variant = 'primary',
  icon: Icon,
  loading = false,
  fullWidth = false,
  disabled,
  accessibilityLabel,
  ...rest
}: ButtonProps) {
  const colors = useThemeColors();
  const inactive = disabled || loading;
  const iconColor = variant === 'primary' || variant === 'danger' ? '#FFFFFF' : colors.accent;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: !!inactive, busy: loading }}
      disabled={inactive}
      className={`min-h-12 flex-row items-center justify-center gap-2 rounded-field px-5 ${
        container[variant]
      } ${fullWidth ? 'w-full' : 'self-start'} ${inactive ? 'opacity-50' : ''}`}
      {...rest}
    >
      {loading ? (
        <ActivityIndicator color={iconColor} />
      ) : (
        Icon && <Icon size={20} color={iconColor} />
      )}
      <Text className={`text-base font-semibold ${label[variant]}`}>{title}</Text>
    </Pressable>
  );
}
