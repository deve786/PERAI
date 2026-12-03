import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';
import { LineChart } from 'react-native-gifted-charts';

import { Card, Screen } from '@cv/components/ui';
import { useDbQuery } from '@cv/db/useDbQuery';
import { findLabTest } from '@cv/db/seeds/labTests';
import { toChartValue } from '@cv/features/labs/core';
import { FlagBadge, FLAG_COLOR, OUTSIDE_NOTE } from '@cv/features/labs/components/FlagBadge';
import { labSeries } from '@cv/features/labs/queries';
import { useCurrentProfile } from '@cv/features/profiles/hooks';
import { formatDisplayDate } from '@cv/lib/dates';
import { ExplainButton } from '@cv/features/assistant/ExplainButton';

export default function LabTestDetail() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const router = useRouter();
  const profile = useCurrentProfile();
  const { width } = useWindowDimensions();
  const series = useDbQuery((db) => labSeries(db, profile?.id ?? '', code), [profile?.id, code]);
  const rows = series.data ?? [];
  const def = findLabTest(code);
  const name = def?.name ?? rows[0]?.testNameRaw ?? code;

  const numeric = rows.filter((r) => r.valueNumeric !== null);
  const latest = rows[rows.length - 1];
  // Reference band from the newest report that printed one (converted to the chart unit).
  const withRange = [...rows].reverse().find((r) => r.refLow !== null || r.refHigh !== null);
  const low =
    withRange?.refLow != null
      ? toChartValue(code, withRange.unit, withRange.refLow)
      : (def?.refLow ?? null);
  const high =
    withRange?.refHigh != null
      ? toChartValue(code, withRange.unit, withRange.refHigh)
      : (def?.refHigh ?? null);

  const data = useMemo(
    () =>
      numeric.map((r) => ({
        value: toChartValue(r.testCode, r.unit, r.valueNumeric as number),
        label: formatDisplayDate(r.testedOn).slice(0, 6),
        dataPointColor: FLAG_COLOR[r.flag],
        dataPointRadius: 6,
        onPress: () => r.visitId && router.push(`/carevault/visit/${r.visitId}`),
      })),
    [numeric, router],
  );
  const maxV = Math.max(...data.map((d) => d.value), high ?? 0, 1) * 1.15;

  return (
    <Screen noTopInset>
      <Text
        accessibilityRole="header"
        className="text-2xl font-bold text-neutral-900 dark:text-neutral-50"
      >
        {name}
      </Text>
      {latest ? <FlagBadge flag={latest.flag} /> : null}
      <ExplainButton
        term={name}
        question={`Explain what ${name} is, and how my results have changed.`}
        context={rows
          .map(
            (r) =>
              `${r.testedOn}: ${r.valueNumeric ?? r.valueText ?? ''} ${r.unit ?? ''} (report range ${r.refText ?? `${r.refLow ?? ''}-${r.refHigh ?? ''}`}, ${r.flag})`,
          )
          .join('\n')}
      />
      {latest && (latest.flag === 'high' || latest.flag === 'low' || latest.flag === 'abnormal') ? (
        <Text className="text-sm text-neutral-600 dark:text-neutral-400">{OUTSIDE_NOTE}</Text>
      ) : null}

      {data.length >= 1 ? (
        <Card>
          <LineChart
            data={data}
            width={width - 112}
            height={200}
            maxValue={maxV}
            spacing={Math.max(48, (width - 140) / Math.max(1, data.length - 1))}
            initialSpacing={16}
            endSpacing={16}
            thickness={3}
            color="#3E7A5A"
            hideRules
            yAxisTextStyle={{ color: '#6B7280', fontSize: 11 }}
            xAxisLabelTextStyle={{ color: '#6B7280', fontSize: 10 }}
            showReferenceLine1={high !== null}
            referenceLine1Position={high ?? 0}
            referenceLine1Config={{ color: '#16A34A', dashWidth: 6, dashGap: 4, thickness: 1.5 }}
            showReferenceLine2={low !== null}
            referenceLine2Position={low ?? 0}
            referenceLine2Config={{ color: '#16A34A', dashWidth: 6, dashGap: 4, thickness: 1.5 }}
            isAnimated={false}
          />
          <Text className="mt-2 text-xs text-neutral-500">
            {low !== null || high !== null
              ? `Reference range: ${low ?? '–'} to ${high ?? '–'} ${def?.unit ?? latest?.unit ?? ''} (green lines). Tap a point to open its report.`
              : 'Tap a point to open its report.'}
          </Text>
        </Card>
      ) : null}

      <Text className="text-lg font-semibold text-neutral-900 dark:text-neutral-50">
        All values
      </Text>
      {[...rows].reverse().map((r) => (
        <Pressable
          key={r.id}
          accessibilityRole="button"
          onPress={() => r.visitId && router.push(`/carevault/visit/${r.visitId}`)}
          className="min-h-14 flex-row items-center justify-between rounded-card border border-neutral-200 bg-white px-4 py-3 dark:border-neutral-800 dark:bg-neutral-900"
        >
          <View>
            <Text className="text-base font-semibold text-neutral-900 dark:text-neutral-50">
              {r.valueNumeric ?? r.valueText} {r.unit ?? ''}
            </Text>
            <Text className="text-sm text-neutral-500">
              {formatDisplayDate(r.testedOn)}
              {r.labName ? ` · ${r.labName}` : ''}
            </Text>
          </View>
          <FlagBadge flag={r.flag} />
        </Pressable>
      ))}
    </Screen>
  );
}
