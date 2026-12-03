import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { Button, Chip, DatePicker, Input, Sheet } from '@cv/components/ui';
import { useDb } from '@cv/db/DbProvider';
import { useDbQuery } from '@cv/db/useDbQuery';
import { VITAL_TYPES, type VitalContext, type VitalType } from '@cv/db/schema';
import { confirmAsync } from '@cv/lib/confirm';
import { todayIso } from '@cv/lib/dates';
import { toast } from '@cv/store/toast';

import {
  checkVital,
  CONTEXT_LABEL,
  toCanonical,
  toDisplay,
  VITAL_META,
  type UnitPrefs,
} from '../model';
import { addVital, getUnitPrefs, DEFAULT_UNITS } from '../queries';

const SHORT: Record<VitalType, string> = {
  bp: 'BP',
  sugar: 'Sugar',
  weight: 'Weight',
  spo2: 'SpO₂',
  temperature: 'Temp',
  pulse: 'Pulse',
  height: 'Height',
};

interface Props {
  visible: boolean;
  onClose: () => void;
  profileId: string;
  initialType?: VitalType;
}

/** Fast entry: type → number(s) → Save. Time defaults to now. */
export function VitalQuickAdd(props: Props) {
  return (
    <Sheet visible={props.visible} onClose={props.onClose} title="Add a reading">
      {/* Mounted only while open, so every opening starts with a fresh form. */}
      {props.visible ? <QuickAddBody {...props} /> : null}
    </Sheet>
  );
}

function QuickAddBody({ onClose, profileId, initialType = 'bp' }: Props) {
  const db = useDb();
  const [type, setType] = useState<VitalType>(initialType);
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [context, setContext] = useState<VitalContext | null>(
    initialType === 'sugar' ? 'fasting' : null,
  );
  const [day, setDay] = useState<string | null>(todayIso());
  const [note, setNote] = useState('');
  const units: UnitPrefs = useDbQuery((d) => getUnitPrefs(d), []).data ?? DEFAULT_UNITS;

  const meta = VITAL_META[type];
  const unit = toDisplay(type, meta.typical[0], units).unit;

  const save = async () => {
    const n1 = parseFloat(a.replace(',', '.'));
    const n2 = type === 'bp' ? parseFloat(b.replace(',', '.')) : null;
    const v1 = Number.isFinite(n1) ? toCanonical(type, n1, units) : null;
    const v2 = n2 !== null && Number.isFinite(n2) ? n2 : type === 'bp' ? null : null;
    const check = checkVital(type, v1, v2);
    if (check.error) return toast.error(check.error);
    if (
      check.unusual &&
      !(await confirmAsync(
        'Are you sure?',
        'This number is unusual. Please check it before saving.',
        'Save anyway',
      ))
    )
      return;
    const now = new Date();
    const measured =
      day && day !== todayIso()
        ? new Date(
            `${day}T${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:00`,
          )
        : now;
    await addVital(db, {
      profileId,
      type,
      value1: v1 as number,
      value2: type === 'bp' ? v2 : null,
      context,
      measuredAt: measured.toISOString(),
      note: note.trim() || null,
    });
    toast.success('Saved');
    if (check.notice) await confirmAsync('Please note', check.notice, 'OK');
    onClose();
  };

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerClassName="gap-3 pb-4">
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerClassName="gap-2"
      >
        {VITAL_TYPES.filter((t) => t !== 'height').map((t) => (
          <Chip
            key={t}
            label={SHORT[t]}
            selected={type === t}
            onPress={() => {
              setType(t);
              setContext(t === 'sugar' ? 'fasting' : null);
            }}
          />
        ))}
      </ScrollView>
      {type === 'bp' ? (
        <View className="flex-row items-end gap-3">
          <View className="flex-1">
            <Input
              label="Top (systolic)"
              keyboardType="number-pad"
              value={a}
              onChangeText={setA}
              autoFocus
              className="text-3xl"
            />
          </View>
          <Text className="pb-4 text-3xl text-neutral-500">/</Text>
          <View className="flex-1">
            <Input
              label="Bottom (diastolic)"
              keyboardType="number-pad"
              value={b}
              onChangeText={setB}
              className="text-3xl"
            />
          </View>
        </View>
      ) : (
        <Input
          label={`${meta.label} (${unit})`}
          keyboardType="decimal-pad"
          value={a}
          onChangeText={setA}
          autoFocus
          className="text-3xl"
        />
      )}
      {meta.contexts ? (
        <View className="flex-row flex-wrap gap-2">
          {meta.contexts.map((c) => (
            <Chip
              key={c}
              label={CONTEXT_LABEL[c]}
              selected={context === c}
              onPress={() => setContext(c)}
            />
          ))}
        </View>
      ) : null}
      <DatePicker
        label="Date (time is now)"
        value={day}
        onChange={setDay}
        maximumDate={new Date()}
      />
      <Input label="Note (optional)" value={note} onChangeText={setNote} />
      <Button title="Save" fullWidth onPress={() => void save()} />
    </ScrollView>
  );
}
