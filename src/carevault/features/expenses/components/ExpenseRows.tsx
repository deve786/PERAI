import { Plus, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { AmountInput, Button, PickerSheet, useThemeColors } from '@cv/components/ui';
import { EXPENSE_CATEGORIES, type ExpenseCategory } from '@cv/db/schema';
import { EXPENSE_CATEGORY_LABEL } from '@cv/lib/docTypes';
import { newId } from '@cv/lib/ids';
import { formatRupees, sumPaise } from '@cv/lib/money';

import type { ExpenseDraft } from '../../visits/schema';

interface Props {
  value: ExpenseDraft[];
  onChange: (rows: ExpenseDraft[]) => void;
}

export function ExpenseRows({ value, onChange }: Props) {
  const colors = useThemeColors();
  const [pickIndex, setPickIndex] = useState<number | null>(null);
  const total = sumPaise(value.map((e) => e.amount ?? 0));
  const update = (i: number, patch: Partial<ExpenseDraft>) =>
    onChange(value.map((e, idx) => (idx === i ? { ...e, ...patch } : e)));

  return (
    <View className="gap-3">
      {value.map((e, i) => (
        <View key={e.key} className="flex-row items-end gap-2">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Category: ${EXPENSE_CATEGORY_LABEL[e.category]}. Tap to change`}
            onPress={() => setPickIndex(i)}
            className="min-h-12 w-32 justify-center rounded-field border border-neutral-300 bg-white px-3 dark:border-neutral-700 dark:bg-neutral-900"
          >
            <Text className="text-base text-neutral-900 dark:text-neutral-50" numberOfLines={1}>
              {EXPENSE_CATEGORY_LABEL[e.category]}
            </Text>
          </Pressable>
          <View className="flex-1">
            <AmountInput
              accessibilityLabel="Amount in rupees"
              valuePaise={e.amount}
              onChangePaise={(amount) => update(i, { amount })}
            />
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Remove expense"
            onPress={() => onChange(value.filter((x) => x.key !== e.key))}
            className="h-12 w-12 items-center justify-center"
          >
            <Trash2 size={20} color={colors.danger} />
          </Pressable>
        </View>
      ))}

      <View className="flex-row items-center justify-between">
        <Button
          title="Add expense"
          icon={Plus}
          variant="secondary"
          onPress={() =>
            onChange([
              ...value,
              {
                key: newId(),
                category: value.length === 0 ? 'consultation' : 'medicine',
                amount: null,
              },
            ])
          }
        />
        {value.length > 0 ? (
          <Text className="text-lg font-semibold text-neutral-900 dark:text-neutral-50">
            Total {formatRupees(total)}
          </Text>
        ) : null}
      </View>

      <PickerSheet
        visible={pickIndex !== null}
        onClose={() => setPickIndex(null)}
        title="Expense category"
        options={EXPENSE_CATEGORIES.map((c) => ({ id: c, label: EXPENSE_CATEGORY_LABEL[c] }))}
        onPick={(c) => {
          if (pickIndex !== null) update(pickIndex, { category: c as ExpenseCategory });
          setPickIndex(null);
        }}
      />
    </View>
  );
}
