import { Plus } from 'lucide-react-native';
import { View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { Button } from '@cv/components/ui';

import { MedicineEditor } from '../../medicines/components/MedicineEditor';
import { emptyDraft, type MedicineDraft } from '../../medicines/model';

interface Props {
  value: MedicineDraft[];
  onChange: (next: MedicineDraft[]) => void;
}

/** Medicines for this visit: read from the paper or added by hand, saved with the visit. */
export function MedicineRows({ value, onChange }: Props) {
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
