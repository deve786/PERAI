import { Stack } from 'expo-router';
import { Download } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { BarList, Button, Card, Chip, Screen } from '@cv/components/ui';
import { useDb } from '@cv/db/DbProvider';
import { useDbQuery } from '@cv/db/useDbQuery';
import { exportExpensesCsv } from '@cv/features/expenses/exportCsv';
import {
  expenseYears,
  monthlyTotals,
  totalsByCategory,
  totalsByHospital,
} from '@cv/features/expenses/queries';
import { useCurrentProfile } from '@cv/features/profiles/hooks';
import { confirmAsync } from '@cv/lib/confirm';
import { formatRupees, sumPaise } from '@cv/lib/money';
import { toast } from '@cv/store/toast';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card className="gap-3">
      <Text
        accessibilityRole="header"
        className="text-lg font-semibold text-neutral-900 dark:text-neutral-50"
      >
        {title}
      </Text>
      {children}
    </Card>
  );
}

export default function SpendingScreen() {
  const db = useDb();
  const profile = useCurrentProfile();
  const profileId = profile?.id ?? null;
  const [picked, setPicked] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const years = useDbQuery((d) => expenseYears(d, profileId), [profileId]);
  const thisYear = String(new Date().getFullYear());
  const year = picked ?? years.data?.[0] ?? thisYear;

  const months = useDbQuery((d) => monthlyTotals(d, profileId), [profileId]);
  const byCategory = useDbQuery((d) => totalsByCategory(d, profileId, year), [profileId, year]);
  const byHospital = useDbQuery((d) => totalsByHospital(d, profileId, year), [profileId, year]);
  const yearTotal = sumPaise((byCategory.data ?? []).map((c) => c.total));

  const exportCsv = async () => {
    const ok = await confirmAsync(
      'Leave the secure app?',
      `This exports your ${year} expenses as a CSV file. Only share it with people you trust.`,
      'Export',
    );
    if (!ok) return;
    setExporting(true);
    try {
      const result = await exportExpensesCsv(db, profileId, year);
      if (result === 'empty') toast.info(`No expenses recorded in ${year}.`);
      if (result === 'unavailable') toast.error('Sharing is not available on this device.');
    } catch {
      toast.error('Could not export the CSV.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <Screen noTopInset>
      <Stack.Screen options={{ title: 'Spending' }} />
      {profile ? (
        <Text className="text-base text-neutral-600 dark:text-neutral-400">
          Healthcare spending for {profile.name}
        </Text>
      ) : null}

      <Section title="Last 12 months">
        <BarList items={months.data ?? []} emphasizeLast />
      </Section>

      <View className="flex-row flex-wrap gap-2">
        {(years.data?.length ? years.data : [thisYear]).map((y) => (
          <Chip key={y} label={y} selected={y === year} onPress={() => setPicked(y)} />
        ))}
      </View>

      <Card className="gap-1">
        <Text className="text-sm text-neutral-600 dark:text-neutral-400">Total in {year}</Text>
        <Text className="text-3xl font-bold text-neutral-900 dark:text-neutral-50">
          {formatRupees(yearTotal)}
        </Text>
      </Card>

      <Section title={`By category · ${year}`}>
        <BarList items={byCategory.data ?? []} />
      </Section>
      <Section title={`By hospital · ${year}`}>
        <BarList items={byHospital.data ?? []} />
      </Section>

      <Button
        title={`Export ${year} as CSV`}
        icon={Download}
        loading={exporting}
        fullWidth
        onPress={() => void exportCsv()}
      />
    </Screen>
  );
}
