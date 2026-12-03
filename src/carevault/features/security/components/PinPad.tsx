import { Delete } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { useThemeColors } from '@cv/components/ui';

export const PIN_LENGTH = 4;

interface PinPadProps {
  title: string;
  subtitle?: string;
  error?: string;
  disabled?: boolean;
  /** Changing this value clears the entered digits (e.g. after a wrong PIN). */
  resetKey?: number | string;
  onComplete: (pin: string) => void;
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'] as const;

export function PinPad({ title, subtitle, error, disabled, resetKey, onComplete }: PinPadProps) {
  const colors = useThemeColors();
  const [digits, setDigits] = useState('');
  const [lastReset, setLastReset] = useState(resetKey);

  if (resetKey !== lastReset) {
    setLastReset(resetKey);
    setDigits('');
  }

  useEffect(() => {
    if (digits.length === PIN_LENGTH) onComplete(digits);
    // onComplete identity changes every render in callers; only react to the digits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [digits]);

  const press = (k: (typeof KEYS)[number]) => {
    if (disabled || k === '') return;
    if (k === 'del') setDigits((d) => d.slice(0, -1));
    else setDigits((d) => (d.length < PIN_LENGTH ? d + k : d));
  };

  return (
    <View className="items-center gap-6">
      <View className="items-center gap-1">
        <Text
          accessibilityRole="header"
          className="text-2xl font-semibold text-neutral-900 dark:text-neutral-50"
        >
          {title}
        </Text>
        {subtitle ? (
          <Text className="text-center text-base text-neutral-600 dark:text-neutral-400">
            {subtitle}
          </Text>
        ) : null}
      </View>

      <View
        className="flex-row gap-4"
        accessible
        accessibilityLabel={`${digits.length} of ${PIN_LENGTH} digits entered`}
      >
        {Array.from({ length: PIN_LENGTH }, (_, i) => (
          <View
            key={i}
            className={`h-4 w-4 rounded-full border-2 ${
              i < digits.length
                ? 'border-accent bg-accent'
                : 'border-neutral-400 dark:border-neutral-600'
            }`}
          />
        ))}
      </View>

      <Text className="min-h-5 text-center text-base text-red-600 dark:text-red-400">
        {error ?? ''}
      </Text>

      <View className="w-full max-w-xs flex-row flex-wrap justify-between gap-y-3">
        {KEYS.map((k, i) => (
          <View key={i} className="w-[30%]">
            {k === '' ? (
              <View className="h-16" />
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={k === 'del' ? 'Delete digit' : k}
                disabled={disabled}
                onPress={() => press(k)}
                className="h-16 items-center justify-center rounded-full bg-neutral-100 active:bg-neutral-200 dark:bg-neutral-800 dark:active:bg-neutral-700"
              >
                {k === 'del' ? (
                  <Delete size={26} color={colors.text} />
                ) : (
                  <Text className="text-3xl font-medium text-neutral-900 dark:text-neutral-50">
                    {k}
                  </Text>
                )}
              </Pressable>
            )}
          </View>
        ))}
      </View>
    </View>
  );
}
