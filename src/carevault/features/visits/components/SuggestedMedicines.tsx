import { Plus } from 'lucide-react-native';
import { View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { Button } from '@cv/components/ui';

import { emptyDraft, type MedicineDraft } from '../../medicines/model';
import type { Suggestion } from '../../ocr/aiTicket';

/** A draft for a suggestion: no times chosen, so it cannot be saved until the person sets them. */
export function draftFromSuggestion(s: Suggestion): MedicineDraft {
  const name = s.name.charAt(0).toUpperCase() + s.name.slice(1);
  return {
    ...emptyDraft(),
    name,
    genericName: name,
    slots: [],
    confidence: 0.3,
    hint: 'Suggested, not written on your paper. Ask your doctor or pharmacist for the dose and times.',
  };
}

interface Props {
  suggestions: Suggestion[];
  onAdd: (draft: MedicineDraft) => void;
}

/**
 * General ideas for the complaint that were NOT on the paper. Nothing here is saved by itself:
 * each one has to be added by hand, and then given times, before it can be kept.
 */
export function SuggestedMedicines({ suggestions, onAdd }: Props) {
  if (suggestions.length === 0) return null;
  return (
    <View className="gap-2 rounded-card border border-amber-500 p-3">
      <Text className="text-base font-semibold text-neutral-900 dark:text-neutral-50">
        Commonly used for this complaint (not on your paper)
      </Text>
      <Text className="text-sm text-neutral-600 dark:text-neutral-400">
        General information only, not a prescription. Ask your doctor or pharmacist before taking
        any of these.
      </Text>
      {suggestions.map((s) => (
        <View key={s.name} className="flex-row items-center justify-between gap-3">
          <View className="flex-1">
            <Text className="text-base text-neutral-900 dark:text-neutral-50">{s.name}</Text>
            {s.why ? (
              <Text className="text-sm text-neutral-600 dark:text-neutral-400">{s.why}</Text>
            ) : null}
          </View>
          <Button
            title="Add"
            icon={Plus}
            variant="secondary"
            onPress={() => onAdd(draftFromSuggestion(s))}
          />
        </View>
      ))}
    </View>
  );
}
