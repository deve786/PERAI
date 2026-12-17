import { Trash2 } from 'lucide-react-native';
import { Pressable, ScrollView, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { Chip, Input } from '@cv/components/ui';
import { MEDICINE_FORMS } from '@cv/db/schema';
import { findMedicine, searchMedicines } from '@cv/db/seeds/medicineCatalog';

import { DEFAULT_SLOT_TIMES, SLOT_LABEL, SLOT_ORDER } from '../dosePlan';
import { checkDraft, patternForSlots, toggleSlot, type MedicineDraft } from '../model';
import { ExplainButton } from '../../assistant/ExplainButton';

const FORM_LABEL: Record<(typeof MEDICINE_FORMS)[number], string> = {
  tablet: 'Tablet',
  capsule: 'Capsule',
  syrup: 'Syrup',
  injection: 'Injection',
  drops: 'Drops',
  ointment: 'Ointment',
  inhaler: 'Inhaler',
  sachet: 'Sachet',
  other: 'Other',
};

const FOOD: { value: MedicineDraft['foodTiming']; label: string }[] = [
  { value: 'before_food', label: 'Before food' },
  { value: 'after_food', label: 'After food' },
  { value: 'with_food', label: 'With food' },
  { value: 'empty_stomach', label: 'Empty stomach' },
  { value: 'any', label: 'Any time' },
];

const Label = ({ children }: { children: string }) => (
  <Text className="text-sm font-medium text-neutral-700 dark:text-neutral-300">{children}</Text>
);

interface Props {
  draft: MedicineDraft;
  onChange: (d: MedicineDraft) => void;
  onRemove?: () => void;
  /** Show an Explain button (review cards). */
  explainable?: boolean;
  /** Show amber/red highlight for low-confidence AI values. */
  showConfidence?: boolean;
}

/** One editable medicine: used on the review screen and for manual add/edit. */
export function MedicineEditor({
  draft: d,
  onChange,
  onRemove,
  showConfidence,
  explainable,
}: Props) {
  const set = (patch: Partial<MedicineDraft>) => onChange({ ...d, ...patch });
  const { errors, warnings } = checkDraft(d);
  const match = findMedicine(d.name);
  const suggestions = d.name.trim().length >= 2 && !match ? searchMedicines(d.name, 5) : [];
  const low = showConfidence && d.confidence !== null && d.confidence < 0.85;
  const border =
    !showConfidence || d.confidence === null
      ? 'border-neutral-200 dark:border-neutral-800'
      : d.confidence >= 0.85
        ? 'border-green-500'
        : d.confidence >= 0.6
          ? 'border-amber-500'
          : 'border-red-500';

  return (
    <View className={`gap-3 rounded-card border-2 bg-white p-4 dark:bg-neutral-900 ${border}`}>
      <View className="flex-row items-center justify-between">
        <Text className="text-lg font-semibold text-neutral-900 dark:text-neutral-50">
          {d.name.trim() || 'New medicine'}
        </Text>
        {onRemove ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Remove this medicine"
            onPress={onRemove}
            className="h-12 w-12 items-center justify-center"
          >
            <Trash2 size={22} color="#DC2626" />
          </Pressable>
        ) : null}
      </View>

      <Input
        label="Medicine name"
        value={d.name}
        autoCapitalize="words"
        detected={low ? true : undefined}
        onChangeText={(name) => {
          const m = findMedicine(name);
          set({ name, genericName: m?.generic ?? d.genericName });
        }}
      />
      {suggestions.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerClassName="gap-2"
        >
          {suggestions.map((s) => (
            <Chip
              key={s.brand}
              label={s.brand}
              small
              onPress={() =>
                set({
                  name: s.brand,
                  genericName: s.generic,
                  // A bare number from handwriting (e.g. "520") is replaced by the real strength.
                  strength:
                    !d.strength || /^\d+(?:\.\d+)?$/.test(d.strength.trim())
                      ? s.strength
                      : d.strength,
                  form: s.form,
                })
              }
            />
          ))}
        </ScrollView>
      ) : null}
      {d.hint ? <Text className="text-sm text-amber-600 dark:text-amber-400">{d.hint}</Text> : null}
      {explainable && d.name.trim() ? (
        <ExplainButton
          term={d.genericName || d.name}
          question={`What is ${d.name}${d.genericName ? ` (${d.genericName})` : ''} generally used for? Keep it general.`}
        />
      ) : null}
      {d.genericName ? (
        <Text className="text-sm text-neutral-500 dark:text-neutral-400">
          Generic: {d.genericName}
        </Text>
      ) : null}

      <View className="flex-row gap-3">
        <View className="flex-1">
          <Input
            label="Strength"
            placeholder="e.g. 650 mg"
            value={d.strength}
            onChangeText={(strength) => set({ strength })}
          />
        </View>
        <View className="flex-1">
          <Input
            label="Dose each time"
            placeholder="e.g. 1, ½, 5 ml"
            value={d.doseAmount}
            onChangeText={(doseAmount) => set({ doseAmount })}
          />
        </View>
      </View>

      <Label>Form</Label>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerClassName="gap-2"
      >
        {MEDICINE_FORMS.map((f) => (
          <Chip
            key={f}
            label={FORM_LABEL[f]}
            selected={d.form === f}
            onPress={() => set({ form: f })}
          />
        ))}
      </ScrollView>

      <Label>When to take</Label>
      <View className="flex-row flex-wrap gap-2">
        {SLOT_ORDER.map((s) => (
          <Chip
            key={s}
            label={`${SLOT_LABEL[s]} ${DEFAULT_SLOT_TIMES[s]}`}
            selected={!d.isSos && d.slots.includes(s)}
            onPress={() => {
              const slots = toggleSlot(d.slots, s);
              set({ slots, isSos: false, frequencyPattern: patternForSlots(slots) });
            }}
          />
        ))}
        <Chip
          label="As needed"
          selected={d.isSos}
          onPress={() => set({ isSos: !d.isSos, slots: [], frequencyPattern: '' })}
        />
      </View>
      {d.frequencyPattern ? (
        <Text className="text-sm text-neutral-500 dark:text-neutral-400">
          Pattern: {d.frequencyPattern}
        </Text>
      ) : null}

      <Label>Food</Label>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerClassName="gap-2"
      >
        {FOOD.map((f) => (
          <Chip
            key={f.value}
            label={f.label}
            selected={d.foodTiming === f.value}
            onPress={() => set({ foodTiming: f.value })}
          />
        ))}
      </ScrollView>

      <View className="flex-row gap-3">
        <View className="flex-1">
          <Input
            label="For how many days"
            keyboardType="number-pad"
            placeholder="Blank = ongoing"
            value={d.durationDays ? String(d.durationDays) : ''}
            onChangeText={(t) => {
              const n = parseInt(t.replace(/\D/g, ''), 10);
              set({ durationDays: Number.isFinite(n) && n > 0 ? n : null });
            }}
          />
        </View>
        <View className="flex-1">
          <Input
            label="Stock (optional)"
            keyboardType="decimal-pad"
            placeholder="Tablets left"
            value={d.stockCount === null ? '' : String(d.stockCount)}
            onChangeText={(t) => {
              const n = parseFloat(t);
              set({ stockCount: Number.isFinite(n) && n >= 0 ? n : null });
            }}
          />
        </View>
      </View>

      <Input
        label="Instructions"
        multiline
        value={d.instructions}
        onChangeText={(instructions) => set({ instructions })}
      />

      {errors.map((e) => (
        <Text key={e} className="text-sm text-red-600 dark:text-red-400">
          {e}
        </Text>
      ))}
      {warnings.map((w) => (
        <Text key={w} className="text-sm text-amber-700 dark:text-amber-400">
          {w}
        </Text>
      ))}
    </View>
  );
}
