import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { strings } from '@cv/lib/strings';

interface SheetProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
}

/** Bottom sheet built on Modal: tap the backdrop or hardware back to close. */
export function Sheet({ visible, onClose, title, children }: SheetProps) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View className="flex-1 justify-end">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={strings.common.close}
          className="absolute inset-0 bg-black/50"
          onPress={onClose}
        />
        <View
          className="max-h-[85%] rounded-t-3xl bg-white px-5 pt-3 dark:bg-neutral-900"
          style={{ paddingBottom: insets.bottom + 16 }}
        >
          <View className="mb-3 h-1.5 w-12 self-center rounded-full bg-neutral-300 dark:bg-neutral-700" />
          {title ? (
            <Text
              accessibilityRole="header"
              className="mb-3 text-lg font-semibold text-neutral-900 dark:text-neutral-50"
            >
              {title}
            </Text>
          ) : null}
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
