import type { ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { KeyboardLift } from '@/components/KeyboardLift';

interface ScreenProps {
  children: ReactNode;
  /** Wrap content in a ScrollView (default true). */
  scroll?: boolean;
  /** Footer pinned above the keyboard/bottom inset (e.g. sticky Save button). */
  footer?: ReactNode;
  /** Skip the top inset when a native header is shown. */
  noTopInset?: boolean;
}

export function Screen({ children, scroll = true, footer, noTopInset }: ScreenProps) {
  const insets = useSafeAreaInsets();
  const body = scroll ? (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerClassName="gap-4 px-4 pb-8 pt-4"
      showsVerticalScrollIndicator={false}
    >
      {children}
    </ScrollView>
  ) : (
    <View className="flex-1 px-4 pt-4">{children}</View>
  );

  return (
    // KeyboardAvoidingView does nothing on Android when the app draws edge to edge, so the
    // keyboard used to sit on top of the pinned Save button. KeyboardLift measures instead.
    <View
      className="flex-1 bg-white dark:bg-neutral-950"
      style={{ paddingTop: noTopInset ? 0 : insets.top }}
    >
      <KeyboardLift style={{ flex: 1 }}>
        {body}
        {footer ? (
          <View
            className="border-t border-neutral-200 bg-white px-4 pt-3 dark:border-neutral-800 dark:bg-neutral-950"
            style={{ paddingBottom: Math.max(insets.bottom, 12) }}
          >
            {footer}
          </View>
        ) : null}
      </KeyboardLift>
    </View>
  );
}
