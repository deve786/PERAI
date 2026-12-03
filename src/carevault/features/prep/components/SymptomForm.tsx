import { useState } from 'react';
import { View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { Button, Chip, Input } from '@cv/components/ui';
import { useDb } from '@cv/db/DbProvider';
import { toast } from '@cv/store/toast';

import { addSymptom } from '../queries';

const SEVERITY = ['1 Mild', '2', '3 Moderate', '4', '5 Severe'];

export function SymptomForm({
  profileId,
  linkedVisitId,
  onSaved,
}: {
  profileId: string;
  linkedVisitId: string | null;
  onSaved?: () => void;
}) {
  const db = useDb();
  const [symptom, setSymptom] = useState('');
  const [severity, setSeverity] = useState(3);
  const [since, setSince] = useState('');
  const [note, setNote] = useState('');

  const save = async () => {
    if (!symptom.trim()) return toast.error('Write the symptom first.');
    await addSymptom(db, {
      profileId,
      symptom: symptom.trim(),
      severity,
      startedOn: since.trim() || null,
      note: note.trim() || null,
      linkedVisitId,
    });
    setSymptom('');
    setNote('');
    setSince('');
    setSeverity(3);
    toast.success('Symptom logged');
    onSaved?.();
  };

  return (
    <View className="gap-3">
      <Input
        label="Symptom"
        placeholder="e.g. Cough at night"
        value={symptom}
        onChangeText={setSymptom}
      />
      <Text className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
        How bad (1–5)
      </Text>
      <View className="flex-row flex-wrap gap-2">
        {SEVERITY.map((s, i) => (
          <Chip
            key={s}
            label={s}
            selected={severity === i + 1}
            onPress={() => setSeverity(i + 1)}
          />
        ))}
      </View>
      <Input
        label="Since when (optional)"
        placeholder="e.g. 3 days, since Monday"
        value={since}
        onChangeText={setSince}
      />
      <Input label="Note (optional)" value={note} onChangeText={setNote} />
      <Button title="Log symptom" fullWidth onPress={() => void save()} />
    </View>
  );
}
