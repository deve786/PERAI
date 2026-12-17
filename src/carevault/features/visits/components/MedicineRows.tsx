import { Plus } from 'lucide-react-native';
import { View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { Button } from '@cv/components/ui';

import { MedicineEditor } from '../../medicines/components/MedicineEditor';
import { emptyDraft, type MedicineDraft } from '../../medicines/model';
import type { Suggestion } from '../../ocr/aiTicket';
import { SuggestedMedicines } from './SuggestedMedicines';

interface Props {
  value: MedicineDraft[];
  onChange: (next: MedicineDraft[]) => void;
  /** Ideas for the complaint that are not on the paper (shown only after an AI read). */
  suggestions?: Suggestion[];
}

/** Medicines for this visit: read from the paper or added by hand, saved with the visit. */
export function MedicineRows({ value, onChange, suggestions = [] }: Props) {
  const open = suggestions.filter(
    (s) => !value.some((d) => d.name.trim().toLowerCase() === s.name.toLowerCase()),
  );
  return (
    <View className="gap-3">
      {value.length === 0 ? (
        <Text className="text-base text-neutral-600 dark:text-neutral-400">
          Medicines on the paper are filled in here when it is read. You can also add them yourself.
        </Text>
      ) : (
        <Text className="text-sm text-neutral-600 dark:text-neutral-400">
          Please check each medicine. Reminders are set up for the times you choose.
        </Text>
      )}
      {value.map((d, i) => (
        <MedicineEditor
          key={d.key}
          draft={d}
          showConfidence
          onChange={(next) => onChange(value.map((x, j) => (j === i ? next : x)))}
          onRemove={() => onChange(value.filter((_, j) => j !== i))}
        />
      ))}
      <SuggestedMedicines
        suggestions={open}
        current={value}
        onAdd={(d) => onChange([...value, d])}
      />
      <Button
        title="Add medicine"
        icon={Plus}
        variant="secondary"
        fullWidth
        onPress={() => onChange([...value, emptyDraft()])}
      />
    </View>
  );
}
