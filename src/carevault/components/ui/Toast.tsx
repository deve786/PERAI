import { CheckCircle2, Info, XCircle } from 'lucide-react-native';
import { useEffect } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@/ThemeContext';

import { strings } from '@cv/lib/strings';
import { useToastStore, type ToastKind } from '@cv/store/toast';

const icons = { success: CheckCircle2, error: XCircle, info: Info } as const;
const iconColor: Record<ToastKind, string> = {
  success: '#34D399',
  error: '#F87171',
  info: '#93C5FD',
};

/** Mount once in the root layout; show messages with `toast.success(...)` etc. */
export function ToastHost() {
  const current = useToastStore((s) => s.current);
  const dismiss = useToastStore((s) => s.dismiss);
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();

  useEffect(() => {
    if (!current) return;
    const timer = setTimeout(dismiss, current.durationMs);
    return () => clearTimeout(timer);
  }, [current, dismiss]);

  if (!current) return null;
  const Icon = icons[current.kind];

  return (
    <View
      pointerEvents="box-none"
      className="absolute inset-x-0 bottom-0 items-center px-4"
      style={{ paddingBottom: insets.bottom + 24, zIndex: 1000, elevation: 1000 }}
    >
      <Animated.View
        key={current.id}
        entering={FadeInDown.duration(180)}
        exiting={FadeOutDown.duration(150)}
        accessibilityLiveRegion="polite"
        className="min-h-12 w-full max-w-md flex-row items-center gap-3 rounded-field px-4 py-2"
        style={{ backgroundColor: colors.ink }}
      >
        <Icon size={22} color={iconColor[current.kind]} />
        <Text className="flex-1 text-base" style={{ color: colors.paper }}>
          {current.text}
        </Text>
        {current.actionLabel ? (
          <Pressable
            accessibilityRole="button"
            className="min-h-12 justify-center px-2"
            onPress={() => {
              current.onAction?.();
              dismiss();
            }}
          >
            <Text className="text-base font-semibold text-teal-300 dark:text-teal-700">
              {current.actionLabel}
            </Text>
          </Pressable>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={strings.toast.dismiss}
            className="h-12 w-8 items-center justify-center"
            onPress={dismiss}
          >
            <Text className="text-lg text-neutral-400">×</Text>
          </Pressable>
        )}
      </Animated.View>
    </View>
  );
}
