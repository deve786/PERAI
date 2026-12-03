import { Pressable, View, type ViewProps } from 'react-native';

interface CardProps extends ViewProps {
  onPress?: () => void;
  accessibilityLabel?: string;
}

const base =
  'rounded-card border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900';

export function Card({
  onPress,
  className,
  children,
  accessibilityLabel,
  ...rest
}: CardProps & { className?: string }) {
  if (onPress) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        onPress={onPress}
        className={`${base} active:opacity-80 ${className ?? ''}`}
        {...rest}
      >
        {children}
      </Pressable>
    );
  }
  return (
    <View className={`${base} ${className ?? ''}`} {...rest}>
      {children}
    </View>
  );
}
