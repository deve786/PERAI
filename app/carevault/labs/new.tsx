import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { Button, Chip, DatePicker, Input, Screen } from '@cv/components/ui';
import { useDb } from '@cv/db/DbProvider';
import { findLabTest, searchLabTests } from '@cv/db/seeds/labTests';
import { emptyLabDraft, numericValue, withFlag, type LabDraft } from '@cv/features/labs/model';
import { insertLabValues } from '@cv/features/labs/queries';
import { useCurrentProfile } from '@cv/features/profiles/hooks';
import { todayIso } from '@cv/lib/dates';
import { toast } from '@cv/store/toast';

export default function NewLabValue() {
  const db = useDb();
  const router = useRouter();
  const profile = useCurrentProfile();
  const params = useLocalSearchParams<{ visitId?: string; date?: string }>();
  const [d, setD] = useState<LabDraft>(emptyLabDraft());
  const [date, setDate] = useState<string | null>(params.date || todayIso());
  const suggestions =
    d.testNameRaw.trim().length >= 2 && !findLabTest(d.testNameRaw)
      ? searchLabTests(d.testNameRaw)
      : [];

  const save = async () => {
    if (!profile || !d.testNameRaw.trim() || !d.valueText.trim() || !date)
      return toast.error('Enter the test, the value and the date.');
    await insertLabValues(db, [withFlag(d)], {
      profileId: profile.id,
      documentId: null,
      visitId: params.visitId ?? null,
      testedOn: date,
      labName: null,
    });
    toast.success('Lab value added');
    router.back();
  };

  return (
    <Screen noTopInset footer={<Button title="Save" fullWidth onPress={() => void save()} />}>
      <Input
        label="Test"
        placeholder="e.g. HbA1c"
        value={d.testNameRaw}
        onChangeText={(t) =>
          setD(
            withFlag({
              ...d,
              testNameRaw: t,
              testCode: findLabTest(t)?.code ?? null,
              unit: d.unit || (findLabTest(t)?.unit ?? ''),
            }),
          )
        }
      />
      {suggestions.length ? (
        <ScrollView
          horizontal
          contentContainerClassName="gap-2"
          showsHorizontalScrollIndicator={false}
        >
          {suggestions.map((s) => (
            <Chip
              key={s.code}
              label={s.name}
              small
              onPress={() =>
                setD(withFlag({ ...d, testNameRaw: s.name, testCode: s.code, unit: s.unit }))
              }
            />
          ))}
        </ScrollView>
      ) : null}
      <Input
        label="Value"
        keyboardType="decimal-pad"
        value={d.valueText}
        onChangeText={(t) => setD(withFlag({ ...d, valueText: t }))}
      />
      <Input label="Unit" value={d.unit} onChangeText={(unit) => setD({ ...d, unit })} />
      <Input
        label="Reference range low (optional)"
        keyboardType="decimal-pad"
        value={d.refLow === null ? '' : String(d.refLow)}
        onChangeText={(t) => setD(withFlag({ ...d, refLow: numericValue(t) }))}
      />
      <Input
        label="Reference range high (optional)"
        keyboardType="decimal-pad"
        value={d.refHigh === null ? '' : String(d.refHigh)}
        onChangeText={(t) => setD(withFlag({ ...d, refHigh: numericValue(t) }))}
      />
      <DatePicker label="Tested on" value={date} onChange={setDate} maximumDate={new Date()} />
      <Text className="text-sm text-neutral-500">Flag: {d.flag}</Text>
    </Screen>
  );
}
