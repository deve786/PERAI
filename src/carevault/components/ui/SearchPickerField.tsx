import { ChevronDown, Plus, X } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { Input } from './Input';
import type { PickerOption } from './PickerSheet';
import { Sheet } from './Sheet';
import { useThemeColors } from './theme';

interface SearchPickerFieldProps {
  label: string;
  placeholder?: string;
  value: string | null;
  options: PickerOption[];
  onChange: (id: string | null) => void;
  /** Called with the typed text when the user taps "Add new". */
  onAddNew?: (query: string) => void;
  addNewLabel?: string;
  detected?: boolean;
  emptyText?: string;
}

/** A field that opens a searchable list in a sheet, with an inline "Add new" row. */
export function SearchPickerField({
  label,
  placeholder = 'Select',
  value,
  options,
  onChange,
  onAddNew,
  addNewLabel = 'Add new',
  detected,
  emptyText = 'Nothing saved yet',
}: SearchPickerFieldProps) {
  const colors = useThemeColors();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const selected = options.find((o) => o.id === value);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q
      ? options.filter((o) => `${o.label} ${o.sublabel ?? ''}`.toLowerCase().includes(q))
      : options;
  }, [options, query]);

  const close = () => {
    setOpen(false);
    setQuery('');
  };

  return (
    <View className="gap-1.5">
      <Text className="text-sm font-medium text-neutral-700 dark:text-neutral-300">{label}</Text>
      <View
        className={`min-h-12 flex-row items-center rounded-field border pl-4 ${
          detected
            ? 'border-amber-500 bg-amber-50 dark:bg-amber-950'
            : 'border-neutral-300 bg-white dark:border-neutral-700 dark:bg-neutral-900'
        }`}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${selected?.label ?? placeholder}`}
          onPress={() => setOpen(true)}
          className="min-h-12 flex-1 flex-row items-center justify-between pr-3"
        >
          <Text
            className={`flex-1 text-base ${selected ? 'text-neutral-900 dark:text-neutral-50' : 'text-neutral-400'}`}
            numberOfLines={1}
          >
            {selected?.label ?? placeholder}
          </Text>
          <ChevronDown size={20} color={colors.muted} />
        </Pressable>
        {selected ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Clear ${label}`}
            onPress={() => onChange(null)}
            className="h-12 w-12 items-center justify-center"
          >
            <X size={20} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>
      {detected ? (
        <Text className="text-xs font-medium text-amber-700 dark:text-amber-400">
          Detected — please check
        </Text>
      ) : null}

      <Sheet visible={open} onClose={close} title={label}>
        <Input
          placeholder="Search"
          value={query}
          onChangeText={setQuery}
          autoFocus
          accessibilityLabel={`Search ${label}`}
        />
        <View className="mt-2">
          {onAddNew ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                const q = query.trim();
                close();
                onAddNew(q);
              }}
              className="min-h-14 flex-row items-center gap-2 border-b border-neutral-100 py-2 dark:border-neutral-800"
            >
              <Plus size={20} color={colors.accent} />
              <Text className="text-base font-medium text-accent">
                {query.trim() ? `${addNewLabel} “${query.trim()}”` : addNewLabel}
              </Text>
            </Pressable>
          ) : null}
          {filtered.length === 0 ? (
            <Text className="py-6 text-center text-base text-neutral-500">{emptyText}</Text>
          ) : (
            filtered.map((o) => (
              <Pressable
                key={o.id}
                accessibilityRole="button"
                accessibilityLabel={o.label}
                onPress={() => {
                  onChange(o.id);
                  close();
                }}
                className="min-h-14 justify-center border-b border-neutral-100 py-2 active:bg-neutral-100 dark:border-neutral-800 dark:active:bg-neutral-800"
              >
                <Text className="text-base text-neutral-900 dark:text-neutral-50">{o.label}</Text>
                {o.sublabel ? (
                  <Text className="text-sm text-neutral-500 dark:text-neutral-400">
                    {o.sublabel}
                  </Text>
                ) : null}
              </Pressable>
            ))
          )}
        </View>
      </Sheet>
    </View>
  );
}
