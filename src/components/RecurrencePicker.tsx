import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Chip, Field, Label, T } from '@/expense/ui';
import { everyLabel, monthChoices, nextBillDate, ymLabel } from '@/expense/autoLogic';
import { prettyDate } from '@/expense/dates';

const PRESETS: { every: number; label: string }[] = [
  { every: 1, label: 'Monthly' },
  { every: 2, label: '2 months' },
  { every: 3, label: '3 months' },
  { every: 6, label: '6 months' },
  { every: 12, label: 'Yearly' },
];

/**
 * How often a bill repeats, and the month its next payment falls in. Shared by the form that adds
 * a bill and the sheet that changes one, so a premium can go from monthly to yearly (or back)
 * by picking another "Repeats" and the month the next payment is due.
 */
export function RecurrencePicker({
  every,
  onEvery,
  anchorYm,
  onAnchor,
  day,
  today,
  nextLabel = 'Next payment month',
}: {
  every: number;
  onEvery: (n: number) => void;
  anchorYm: string;
  onAnchor: (ym: string) => void;
  /** The day of the month it is paid on, to say the date of the next payment. */
  day: number;
  today: string;
  nextLabel?: string;
}) {
  const isPreset = PRESETS.some((p) => p.every === every);
  const [other, setOther] = useState(!isPreset);
  const [typed, setTyped] = useState(isPreset ? '' : String(every));
  const months = monthChoices(today, 13);
  // A month before today's cannot be the next one; an older saved month is still shown.
  const shown = months.includes(anchorYm) ? months : [anchorYm, ...months];
  const next = nextBillDate({ day: Number.isInteger(day) && day >= 1 && day <= 31 ? day : 1, today, every, anchorYm });

  return (
    <View>
      <Label>Repeats</Label>
      <View style={styles.chips}>
        {PRESETS.map((p) => (
          <Chip
            key={p.every}
            label={p.label}
            active={!other && every === p.every}
            onPress={() => {
              setOther(false);
              onEvery(p.every);
            }}
          />
        ))}
        <Chip label="Other" active={other} onPress={() => setOther(true)} />
      </View>
      {other ? (
        <Field
          value={typed}
          onChangeText={(t) => {
            const clean = t.replace(/[^0-9]/g, '').slice(0, 2);
            setTyped(clean);
            const n = parseInt(clean, 10);
            if (n >= 1) onEvery(n);
          }}
          placeholder="Every how many months, e.g. 4"
          keyboardType="number-pad"
          containerStyle={{ marginBottom: 4 }}
        />
      ) : null}

      <Label style={{ marginTop: 12 }}>{nextLabel}</Label>
      <View style={styles.chips}>
        {shown.map((ym) => (
          <Chip key={ym} label={ymLabel(ym)} active={anchorYm === ym} onPress={() => onAnchor(ym)} />
        ))}
      </View>
      <T size={13} sub style={{ marginTop: 2, lineHeight: 18 }}>
        {everyLabel(every)}. Next payment {prettyDate(next)}, then {every === 1 ? 'every month' : every === 12 ? 'every year' : `every ${every} months`}.
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap' },
});
