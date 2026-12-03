import { Pressable, ScrollView, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

export interface TabDef<T extends string> {
  id: T;
  label: string;
  count?: number;
}

/** Scrollable pill tabs with a count badge; one section is shown at a time. */
export function DetailTabs<T extends string>({
  tabs,
  active,
  onChange,
}: {
  tabs: TabDef<T>[];
  active: T;
  onChange: (id: T) => void;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerClassName="gap-2 py-1"
      accessibilityRole="tablist"
    >
      {tabs.map((t) => {
        const on = t.id === active;
        return (
          <Pressable
            key={t.id}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${t.label}${t.count ? `, ${t.count}` : ''}`}
            onPress={() => onChange(t.id)}
            className={`min-h-11 flex-row items-center gap-2 rounded-full px-4 ${on ? 'bg-accent' : 'border border-neutral-300 bg-white dark:border-neutral-700 dark:bg-neutral-900'}`}
          >
            <Text
              className={`text-base font-medium ${on ? 'text-white' : 'text-neutral-800 dark:text-neutral-100'}`}
            >
              {t.label}
            </Text>
            {t.count ? (
              <View
                className={`min-w-6 items-center rounded-full px-1.5 ${on ? 'bg-white/25' : 'bg-neutral-200 dark:bg-neutral-700'}`}
              >
                <Text
                  className={`text-sm font-semibold ${on ? 'text-white' : 'text-neutral-700 dark:text-neutral-200'}`}
                >
                  {t.count}
                </Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
