import { useRouter } from 'expo-router';
import { format } from 'date-fns';
import { useState } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';
import { BarChart } from 'react-native-gifted-charts';

import { Card, Chip, Screen } from '@cv/components/ui';
import { useDbQuery } from '@cv/db/useDbQuery';
import { dashboardYears, loadDashboard } from '@cv/features/dashboard/queries';
import { FlagBadge } from '@cv/features/labs/components/FlagBadge';
import { Sparkline } from '@cv/features/labs/components/Sparkline';
import { useCurrentProfile } from '@cv/features/profiles/hooks';
import { formatVital, DEFAULT_UNITS } from '@cv/features/vitals/model';
import { daysLeftLabel, daysUntil, formatDisplayDate } from '@cv/lib/dates';
import { EXPENSE_CATEGORY_LABEL } from '@cv/lib/docTypes';
import { formatRupees } from '@cv/lib/money';
import type { ExpenseCategory } from '@cv/db/schema';

const MONTHS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];

const Title = ({ children }: { children: string }) => (
  <Text
    accessibilityRole="header"
    className="text-lg font-semibold text-neutral-900 dark:text-neutral-50"
  >
    {children}
  </Text>
);
const Line = ({ children }: { children: React.ReactNode }) => (
  <Text className="text-base text-neutral-700 dark:text-neutral-300">{children}</Text>
);

export default function DashboardScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const profile = useCurrentProfile();
  const pid = profile?.id ?? '';
  const [year, setYear] = useState(new Date().getFullYear());
  const years = useDbQuery((db) => dashboardYears(db, pid), [pid]);
  const q = useDbQuery((db) => loadDashboard(db, pid, year), [pid, year]);
  const d = q.data;
  if (!d) return <Screen noTopInset>{null}</Screen>;

  const bars = (vals: number[], color: string, scale = 1) =>
    vals.map((v, i) => ({ value: v / scale, label: MONTHS[i], frontColor: color }));
  const chartW = width - 96;
  const fu = d.nextFollowUp;

  return (
    <Screen noTopInset>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerClassName="gap-2"
      >
        {(years.data ?? [year]).map((y) => (
          <Chip key={y} label={String(y)} selected={y === year} onPress={() => setYear(y)} />
        ))}
      </ScrollView>

      <Card className="gap-1">
        <Title>Next up</Title>
        {fu ? (
          <Line>
            Follow-up {formatDisplayDate(fu.date)} ({daysLeftLabel(daysUntil(fu.date) ?? 0)})
            {fu.hospital ? ` · ${fu.hospital}` : ''}
          </Line>
        ) : (
          <Line>No follow-up booked.</Line>
        )}
        <Line>
          {d.nextDoseAt
            ? `Next medicines at ${format(new Date(d.nextDoseAt), 'd MMM, h:mm a')}`
            : 'No medicine reminders scheduled.'}
        </Line>
        {d.refills ? <Line>Refills needed: {d.refills}</Line> : null}
      </Card>

      <Card
        className="gap-2"
        onPress={() => router.push('/carevault')}
        accessibilityLabel={`Visits in ${year}: ${d.visits.count}`}
      >
        <Title>{`Visits in ${year}: ${d.visits.count}`}</Title>
        <BarChart
          data={bars(d.visits.perMonth, '#0F9D8A')}
          width={chartW}
          height={120}
          barWidth={Math.max(8, chartW / 24)}
          spacing={Math.max(4, chartW / 36)}
          hideRules
          noOfSections={3}
          yAxisTextStyle={{ color: '#6B7280', fontSize: 10 }}
          xAxisLabelTextStyle={{ color: '#6B7280', fontSize: 10 }}
          isAnimated={false}
        />
        <Text className="text-sm text-neutral-600 dark:text-neutral-400">
          {d.visits.topHospitals.length
            ? `Most visited: ${d.visits.topHospitals.map((h) => `${h.name} (${h.count})`).join(', ')}`
            : 'No visits this year.'}
        </Text>
        {d.visits.topDoctors.length ? (
          <Text className="text-sm text-neutral-600 dark:text-neutral-400">
            Doctors: {d.visits.topDoctors.map((h) => `${h.name} (${h.count})`).join(', ')}
          </Text>
        ) : null}
      </Card>

      <Card
        className="gap-2"
        onPress={() => router.push('/carevault/spending')}
        accessibilityLabel={`Spent ${formatRupees(d.spend.total)} in ${year}`}
      >
        <Title>{`Spent in ${year}: ${formatRupees(d.spend.total)}`}</Title>
        <Text className="text-sm text-neutral-600 dark:text-neutral-400">
          {d.spend.change === null
            ? `Last year: ${formatRupees(d.spend.lastYear)}`
            : `${d.spend.change >= 0 ? 'Up' : 'Down'} ${Math.abs(d.spend.change)}% from last year (${formatRupees(d.spend.lastYear)})`}
        </Text>
        <BarChart
          data={bars(d.spend.perMonth, '#2563EB', 100)}
          width={chartW}
          height={120}
          barWidth={Math.max(8, chartW / 24)}
          spacing={Math.max(4, chartW / 36)}
          hideRules
          noOfSections={3}
          yAxisTextStyle={{ color: '#6B7280', fontSize: 10 }}
          xAxisLabelTextStyle={{ color: '#6B7280', fontSize: 10 }}
          isAnimated={false}
        />
        {d.spend.byCategory.slice(0, 4).map((c) => (
          <View key={c.category} className="flex-row justify-between">
            <Line>{EXPENSE_CATEGORY_LABEL[c.category as ExpenseCategory] ?? c.category}</Line>
            <Line>{formatRupees(c.amount)}</Line>
          </View>
        ))}
      </Card>

      <Card className="gap-2" onPress={() => router.push('/carevault/(tabs)/medicines')}>
        <Title>Medicines</Title>
        <Line>
          Doses taken: this week {d.meds.week ?? '–'}% · last 30 days {d.meds.month ?? '–'}%
        </Line>
        <View
          className="flex-row flex-wrap gap-1"
          accessibilityLabel={`${d.meds.dots.filter((x) => x.state === 'all').length} of the last 30 days with every dose taken`}
        >
          {d.meds.dots.map((x) => (
            <View
              key={x.day}
              className={`h-4 w-4 rounded-full ${x.state === 'all' ? 'bg-green-500' : x.state === 'some' ? 'bg-amber-500' : 'bg-neutral-300 dark:bg-neutral-700'}`}
            />
          ))}
        </View>
        <Text className="text-xs text-neutral-500">
          Green: all doses taken · Amber: some missed or skipped · Grey: none scheduled
        </Text>
      </Card>

      {d.labs.length ? (
        <View className="gap-2">
          <Title>Key lab results</Title>
          <View className="flex-row flex-wrap gap-3">
            {d.labs.slice(0, 6).map((t) => {
              const last = t.spark[t.spark.length - 1];
              const diff =
                t.previous !== null && last !== undefined
                  ? Math.round((last - t.previous) * 100) / 100
                  : null;
              return (
                <View key={t.key} style={{ width: '48%' }}>
                  <Card
                    onPress={() =>
                      router.push({ pathname: '/carevault/labs/[code]', params: { code: t.key } })
                    }
                    className="gap-1"
                  >
                    <Text className="text-sm font-semibold text-neutral-900 dark:text-neutral-50">
                      {t.name}
                    </Text>
                    <Text className="text-lg font-bold text-neutral-900 dark:text-neutral-50">
                      {t.latest.valueNumeric ?? t.latest.valueText} {t.unit ?? ''}
                    </Text>
                    <FlagBadge flag={t.latest.flag} />
                    {diff !== null ? (
                      <Text className="text-xs text-neutral-500">
                        {diff > 0 ? '+' : ''}
                        {diff} since previous
                      </Text>
                    ) : null}
                    <Sparkline values={t.spark} color="#0F9D8A" />
                  </Card>
                </View>
              );
            })}
          </View>
        </View>
      ) : null}

      {Object.keys(d.vitals).length ? (
        <Card className="gap-1" onPress={() => router.push('/carevault/vitals')}>
          <Title>Vitals</Title>
          {(['bp', 'sugar', 'weight'] as const).map((t) => {
            const v = d.vitals[t];
            if (!v) return null;
            return (
              <Line key={t}>
                {t === 'bp' ? 'BP' : t === 'sugar' ? 'Sugar' : 'Weight'}:{' '}
                {formatVital(t, v.latest.value1, v.latest.value2, DEFAULT_UNITS)} (30-day average{' '}
                {t === 'bp' ? `${Math.round(v.avg1 ?? 0)}/${Math.round(v.avg2 ?? 0)}` : v.avg1})
              </Line>
            );
          })}
        </Card>
      ) : null}

      <Card className="gap-1">
        <Title>Your data</Title>
        <Line>Papers waiting for review: {d.dataHealth.toReview}</Line>
        <Line>Visits with no documents: {d.dataHealth.visitsWithoutDocs}</Line>
        <Line>
          Last backup:{' '}
          {d.dataHealth.lastBackup
            ? formatDisplayDate(d.dataHealth.lastBackup.slice(0, 10))
            : 'never'}
        </Line>
      </Card>
    </Screen>
  );
}
