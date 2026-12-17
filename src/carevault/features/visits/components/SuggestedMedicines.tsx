import { Plus } from 'lucide-react-native';
import { View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { Button } from '@cv/components/ui';

import type { MedicineDraft } from '../../medicines/model';
import { draftForSuggestion, scheduleFromPaper, typicalFor } from '../../medicines/suggest';
import type { Suggestion } from '../../ocr/aiTicket';

interface Props {
  suggestions: Suggestion[];
  /** The medicines already in the list, so a suggestion can follow the paper's schedule. */
  current: MedicineDraft[];
  onAdd: (draft: MedicineDraft) => void;
}

/**
 * General ideas for the complaint that were NOT on the paper. Nothing here is saved by itself:
 * each one has to be added by hand, and then given times, before it can be kept.
 */
export function SuggestedMedicines({ suggestions, current, onAdd }: Props) {
  const paper = scheduleFromPaper(current);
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
            <Text className="text-base text-neutral-900 dark:text-neutral-50">
              {s.name.charAt(0).toUpperCase() + s.name.slice(1)}
              {typicalFor(s.name) ? ` ${typicalFor(s.name)?.strength}` : ''}
            </Text>
            <Text className="text-sm text-neutral-600 dark:text-neutral-400">
              {[s.why, paper ? `adds the paper's ${paper.frequencyPattern || 'schedule'}` : '']
                .filter(Boolean)
                .join(' · ')}
            </Text>
          </View>
          <Button
            title="Add"
            icon={Plus}
            variant="secondary"
            onPress={() => onAdd(draftForSuggestion(s, paper))}
          />
        </View>
      ))}
    </View>
  );
}
