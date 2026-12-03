import { Pressable } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { Sheet } from './Sheet';

export interface PickerOption {
  id: string;
  label: string;
  sublabel?: string;
}

interface PickerSheetProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  options: PickerOption[];
  onPick: (id: string) => void;
  emptyText?: string;
}

/** Simple single-choice list in a bottom sheet (merge targets, pickers). */
export function PickerSheet({
  visible,
  onClose,
  title,
  options,
  onPick,
  emptyText,
}: PickerSheetProps) {
  return (
    <Sheet visible={visible} onClose={onClose} title={title}>
      {options.length === 0 ? (
        <Text className="py-6 text-center text-base text-neutral-500">{emptyText ?? '—'}</Text>
      ) : (
        options.map((o) => (
          <Pressable
            key={o.id}
            accessibilityRole="button"
            accessibilityLabel={o.label}
            onPress={() => onPick(o.id)}
            className="min-h-14 justify-center border-b border-neutral-100 py-2 active:bg-neutral-100 dark:border-neutral-800 dark:active:bg-neutral-800"
          >
            <Text className="text-base text-neutral-900 dark:text-neutral-50">{o.label}</Text>
            {o.sublabel ? (
              <Text className="text-sm text-neutral-500 dark:text-neutral-400">{o.sublabel}</Text>
            ) : null}
          </Pressable>
        ))
      )}
    </Sheet>
  );
}
