import { Pressable, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

interface SegmentedControlProps<T extends string> {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
}: SegmentedControlProps<T>) {
  return (
    <View
      accessibilityRole="tablist"
      className="flex-row rounded-field bg-neutral-100 p-1 dark:bg-neutral-800"
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(o.value)}
            className={`min-h-11 flex-1 items-center justify-center rounded-lg ${
              active ? 'bg-white dark:bg-neutral-950' : ''
            }`}
          >
            <Text
              className={`text-base ${
                active ? 'font-semibold text-accent' : 'text-neutral-600 dark:text-neutral-400'
              }`}
            >
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
