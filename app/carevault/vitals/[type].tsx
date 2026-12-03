import { useLocalSearchParams, useRouter } from 'expo-router';
import { format, subDays } from 'date-fns';
import { useMemo, useState } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';
import { LineChart } from 'react-native-gifted-charts';

import { Button, Card, Chip, PickerSheet, Screen, SegmentedControl } from '@cv/components/ui';
import { useDb } from '@cv/db/DbProvider';
import type { VitalContext, VitalType } from '@cv/db/schema';
import { useDbQuery } from '@cv/db/useDbQuery';
import { useCurrentProfile } from '@cv/features/profiles/hooks';
import { VitalQuickAdd } from '@cv/features/vitals/components/VitalQuickAdd';
import {
  CONTEXT_LABEL,
  formatVital,
  statsOf,
  toDisplay,
  VITAL_META,
} from '@cv/features/vitals/model';
import {
  deleteVital,
  getUnitPrefs,
  labGlucose,
  listVitals,
  DEFAULT_UNITS,
} from '@cv/features/vitals/queries';
import {
  getVitalReminder,
  setVitalReminder,
  VITAL_REMINDER_TYPES,
  type VitalReminderType,
} from '@cv/features/vitals/reminders';
import { confirmAsync } from '@cv/lib/confirm';

type Range = '7d' | '30d' | '90d' | '1y';
const DAYS: Record<Range, number> = { '7d': 7, '30d': 30, '90d': 90, '1y': 365 };
const TIMES = ['', '06:00', '07:00', '08:00', '09:00', '18:00', '20:00', '21:00'];

export default function VitalDetail() {
  const { type } = useLocalSearchParams<{ type: VitalType }>();
  const db = useDb();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const profile = useCurrentProfile();
  const pid = profile?.id ?? '';
  const [range, setRange] = useState<Range>('30d');
  const [ctx, setCtx] = useState<VitalContext | 'all'>('all');
  const [adding, setAdding] = useState(false);
  const [remOpen, setRemOpen] = useState(false);
  const meta = VITAL_META[type];
  const from = subDays(new Date(), DAYS[range]).toISOString();

  const rowsQ = useDbQuery((d) => listVitals(d, pid, type, from), [pid, type, from]);
  const units = useDbQuery((d) => getUnitPrefs(d), []).data ?? DEFAULT_UNITS;
  const labs = useDbQuery(
    (d) => (type === 'sugar' ? labGlucose(d, pid, from.slice(0, 10)) : Promise.resolve([])),
    [pid, type, from],
  );
  const reminder = useDbQuery(
    (d) =>
      (VITAL_REMINDER_TYPES as readonly string[]).includes(type)
        ? getVitalReminder(d, type as VitalReminderType)
        : Promise.resolve(''),
    [type],
  );

  const rows = useMemo(
    () => (rowsQ.data ?? []).filter((r) => ctx === 'all' || r.context === ctx),
    [rowsQ.data, ctx],
  );
  const s = statsOf(rows);
  const disp = (v: number) => toDisplay(type, v, units).value;

  const line1 = rows.map((r) => ({
    value: disp(r.value1),
    label: format(new Date(r.measuredAt), 'd MMM'),
    dataPointColor: '#3E7A5A',
  }));
  const line2 =
    type === 'bp'
      ? rows.map((r) => ({ value: r.value2 ?? 0, dataPointColor: '#2563EB' }))
      : (labs.data ?? [])
          .filter((l) => l.value !== null)
          .map((l) => ({ value: disp(l.value as number), dataPointColor: '#B45309' }));
  const maxV = Math.max(1, ...line1.map((p) => p.value), ...line2.map((p) => p.value)) * 1.15;

  return (
    <Screen noTopInset>
      <Text
        accessibilityRole="header"
        className="text-2xl font-bold text-neutral-900 dark:text-neutral-50"
      >
        {meta.label}
      </Text>
      <SegmentedControl
        value={range}
        onChange={setRange}
        options={(['7d', '30d', '90d', '1y'] as Range[]).map((r) => ({
          value: r,
          label: r === '1y' ? '1 year' : r.replace('d', ' days'),
        }))}
      />
      {meta.contexts && type === 'sugar' ? (
        <View className="flex-row flex-wrap gap-2">
          <Chip label="All" selected={ctx === 'all'} onPress={() => setCtx('all')} small />
          {meta.contexts.map((c) => (
            <Chip
              key={c}
              small
              label={CONTEXT_LABEL[c]}
              selected={ctx === c}
              onPress={() => setCtx(c)}
            />
          ))}
        </View>
      ) : null}

      <Card>
        {line1.length >= 2 ? (
          <LineChart
            data={line1}
            data2={line2.length ? line2 : undefined}
            width={width - 112}
            height={200}
            maxValue={maxV}
            spacing={Math.max(28, (width - 140) / Math.max(1, line1.length - 1))}
            initialSpacing={12}
            color1="#3E7A5A"
            color2={type === 'bp' ? '#2563EB' : '#B45309'}
            thickness={3}
            hideRules
            yAxisTextStyle={{ color: '#6B7280', fontSize: 11 }}
            xAxisLabelTextStyle={{ color: '#6B7280', fontSize: 9 }}
            isAnimated={false}
          />
        ) : (
          <Text className="text-base text-neutral-500">
            Add at least two readings to see a chart.
          </Text>
        )}
        <Text
          className="mt-2 text-sm text-neutral-600 dark:text-neutral-400"
          accessibilityRole="summary"
        >
          {s.count
            ? `${s.count} reading${s.count === 1 ? '' : 's'} in ${range === '1y' ? 'a year' : `${DAYS[range]} days`}. Average ${type === 'bp' ? `${Math.round(s.avg1 ?? 0)}/${Math.round(s.avg2 ?? 0)}` : disp(s.avg1 ?? 0)}, lowest ${disp(s.min1 ?? 0)}, highest ${disp(s.max1 ?? 0)}.`
            : 'No readings in this period.'}
          {type === 'bp' ? ' Green line: top number. Blue line: bottom number.' : ''}
          {type === 'sugar' && (labs.data?.length ?? 0) > 0 ? ' Brown points: lab results.' : ''}
        </Text>
      </Card>

      <Button title="Add a reading" fullWidth onPress={() => setAdding(true)} />
      {(VITAL_REMINDER_TYPES as readonly string[]).includes(type) ? (
        <Button
          title={reminder.data ? `Daily reminder: ${reminder.data}` : 'Set a daily reminder'}
          variant="secondary"
          fullWidth
          onPress={() => setRemOpen(true)}
        />
      ) : null}

      <Text className="text-lg font-semibold text-neutral-900 dark:text-neutral-50">Readings</Text>
      {[...rows].reverse().map((r) => (
        <Pressable
          key={r.id}
          accessibilityRole="button"
          accessibilityHint="Long press to delete"
          onLongPress={async () => {
            if (await confirmAsync('Delete this reading?', '', 'Delete', true))
              await deleteVital(db, r.id);
          }}
          className="min-h-14 flex-row items-center justify-between rounded-card border border-neutral-200 bg-white px-4 py-3 dark:border-neutral-800 dark:bg-neutral-900"
        >
          <View>
            <Text className="text-lg font-semibold text-neutral-900 dark:text-neutral-50">
              {formatVital(type, r.value1, r.value2, units)}
            </Text>
            <Text className="text-sm text-neutral-500">
              {format(new Date(r.measuredAt), 'd MMM yyyy, h:mm a')}
              {r.context ? ` · ${CONTEXT_LABEL[r.context]}` : ''}
              {r.note ? ` · ${r.note}` : ''}
            </Text>
          </View>
        </Pressable>
      ))}

      {pid ? (
        <VitalQuickAdd
          visible={adding}
          onClose={() => setAdding(false)}
          profileId={pid}
          initialType={type}
        />
      ) : null}
      <PickerSheet
        visible={remOpen}
        onClose={() => setRemOpen(false)}
        title="Remind me every day at"
        options={TIMES.map((t) => ({ id: t || 'off', label: t || 'No reminder' }))}
        onPick={(id) => {
          setRemOpen(false);
          void setVitalReminder(db, type as VitalReminderType, id === 'off' ? '' : id).then(() =>
            reminder.refresh(),
          );
        }}
      />
      <Text className="text-center text-xs text-neutral-500">
        {router.canGoBack() ? 'Long-press a reading to delete it.' : ''}
      </Text>
    </Screen>
  );
}
