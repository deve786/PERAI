import { forwardRef, type ComponentRef, type ReactNode } from 'react';
import { View, type TextInputProps } from 'react-native';
import { Text, TextInput } from '@cv/components/ui/Text';

import { useThemeColors } from './theme';

export interface InputProps extends TextInputProps {
  label?: string;
  error?: string;
  hint?: string;
  /** Shows the "Detected — please check" highlight for OCR-prefilled values. */
  detected?: boolean;
  /** Content rendered at the start of the field (e.g. a currency symbol). */
  prefix?: ReactNode;
  /** Content rendered at the end of the field (e.g. a clear button). */
  suffix?: ReactNode;
}

export const Input = forwardRef<ComponentRef<typeof TextInput>, InputProps>(function Input(
  {
    label,
    error,
    hint,
    detected,
    prefix,
    suffix,
    multiline,
    style,
    accessibilityLabel,
    className,
    ...rest
  },
  ref,
) {
  const colors = useThemeColors();
  const border = error
    ? 'border-red-500'
    : detected
      ? 'border-amber-500'
      : 'border-neutral-300 dark:border-neutral-700';

  return (
    <View className="gap-1.5">
      {label ? (
        <Text className="text-sm font-medium text-neutral-700 dark:text-neutral-300">{label}</Text>
      ) : null}
      <View
        className={`flex-row items-center rounded-field border bg-white px-4 dark:bg-neutral-900 ${border} ${
          detected ? 'bg-amber-50 dark:bg-amber-950' : ''
        }`}
      >
        {prefix}
        <TextInput
          ref={ref}
          accessibilityLabel={accessibilityLabel ?? label}
          placeholderTextColor={colors.placeholder}
          multiline={multiline}
          textAlignVertical={multiline ? 'top' : 'center'}
          className={`flex-1 text-base text-neutral-900 dark:text-neutral-50 ${
            multiline ? 'min-h-24 py-3' : 'min-h-12'
          } ${className ?? ''}`}
          style={style}
          {...rest}
        />
        {suffix}
      </View>
      {detected && !error ? (
        <Text className="text-xs font-medium text-amber-700 dark:text-amber-400">
          Detected — please check
        </Text>
      ) : null}
      {error ? <Text className="text-xs text-red-600 dark:text-red-400">{error}</Text> : null}
      {hint && !error && !detected ? (
        <Text className="text-xs text-neutral-500 dark:text-neutral-400">{hint}</Text>
      ) : null}
    </View>
  );
});
