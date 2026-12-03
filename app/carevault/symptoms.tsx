import { View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { Button, Screen } from '@cv/components/ui';
import { useDb } from '@cv/db/DbProvider';
import { useDbQuery } from '@cv/db/useDbQuery';
import { SymptomForm } from '@cv/features/prep/components/SymptomForm';
import { deleteSymptom, listSymptoms } from '@cv/features/prep/queries';
import { useCurrentProfile } from '@cv/features/profiles/hooks';
import { formatDisplayDate } from '@cv/lib/dates';

export default function SymptomsScreen() {
  const db = useDb();
  const profile = useCurrentProfile();
  const pid = profile?.id ?? '';
  const list = useDbQuery((d) => listSymptoms(d, pid), [pid]);
  return (
    <Screen noTopInset>
      {pid ? <SymptomForm profileId={pid} linkedVisitId={null} /> : null}
      <Text className="mt-2 text-lg font-semibold text-neutral-900 dark:text-neutral-50">
        Logged symptoms
      </Text>
      {(list.data ?? []).length === 0 ? (
        <Text className="text-base text-neutral-500">No symptoms logged yet.</Text>
      ) : null}
      {(list.data ?? []).map((s) => (
        <View
          key={s.id}
          className="flex-row items-center justify-between rounded-card border border-neutral-200 bg-white px-4 py-3 dark:border-neutral-800 dark:bg-neutral-900"
        >
          <View className="flex-1">
            <Text className="text-base font-semibold text-neutral-900 dark:text-neutral-50">
              {s.symptom} · {s.severity}/5
            </Text>
            <Text className="text-sm text-neutral-500">
              {formatDisplayDate(s.loggedAt.slice(0, 10))}
              {s.startedOn ? ` · since ${s.startedOn}` : ''}
              {s.note ? ` · ${s.note}` : ''}
            </Text>
          </View>
          <Button title="Delete" variant="ghost" onPress={() => void deleteSymptom(db, s.id)} />
        </View>
      ))}
    </Screen>
  );
}
