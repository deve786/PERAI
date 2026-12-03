import { FlashList } from '@shopify/flash-list';
import { useRouter } from 'expo-router';
import { FileText, Plus, Search, SlidersHorizontal } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Chip, EmptyState, useThemeColors } from '@cv/components/ui';
import type { DocumentType } from '@cv/db/schema';
import { useDbQuery } from '@cv/db/useDbQuery';
import { BackupNudge } from '@cv/features/backup/components/BackupNudge';
import { MonthSpendCard } from '@cv/features/expenses/components/MonthSpendCard';
import { monthSpend } from '@cv/features/expenses/queries';
import { useCurrentProfile } from '@cv/features/profiles/hooks';
import { ProfileSwitcher } from '@cv/features/profiles/components/ProfileSwitcher';
import {
  FilterSheet,
  NO_FILTERS,
  countActive,
  type HomeFilters,
} from '@cv/features/visits/components/FilterSheet';
import { QuickActions } from '@cv/features/home/QuickActions';
import { RefillCard } from '@cv/features/medicines/components/RefillCard';
import { ReviewBanner } from '@cv/features/ai/components/ReviewBanner';
import { UpcomingCard } from '@cv/features/visits/components/UpcomingCard';
import { VisitRow } from '@cv/features/visits/components/VisitRow';
import { groupByMonth, listUpcomingFollowUps } from '@cv/features/visits/homeQueries';
import { listVisits } from '@cv/features/visits/queries';
import type { VisitListItem } from '@cv/features/visits/types';
import { formatMonthHeading } from '@cv/lib/dates';
import { strings } from '@cv/lib/strings';

type Row =
  | { kind: 'header'; label: string; key: string }
  | { kind: 'visit'; visit: VisitListItem; key: string };

const TYPE_CHIPS: { label: string; value: DocumentType | null }[] = [
  { label: 'All', value: null },
  { label: 'OP tickets', value: 'op_ticket' },
  { label: 'Prescriptions', value: 'prescription' },
  { label: 'Lab reports', value: 'lab_report' },
  { label: 'Bills', value: 'bill' },
];

function greeting(date = new Date()): string {
  const h = date.getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export default function HomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const profile = useCurrentProfile();
  const profileId = profile?.id ?? null;
  const [docType, setDocType] = useState<DocumentType | null>(null);
  const [filters, setFilters] = useState<HomeFilters>(NO_FILTERS);
  const [filterOpen, setFilterOpen] = useState(false);

  const visits = useDbQuery(
    (db) => listVisits(db, { profileId, docType, ...filters }),
    [profileId, docType, filters],
  );
  const upcoming = useDbQuery((db) => listUpcomingFollowUps(db, profileId), [profileId]);
  const spend = useDbQuery((db) => monthSpend(db, profileId), [profileId]);

  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    for (const g of groupByMonth(visits.data ?? [], formatMonthHeading)) {
      out.push({ kind: 'header', label: g.heading, key: `h-${g.heading}` });
      for (const v of g.items) out.push({ kind: 'visit', visit: v, key: v.id });
    }
    return out;
  }, [visits.data]);

  const active = countActive(filters);
  const hasAnyVisits = (visits.data?.length ?? 0) > 0 || active > 0 || docType !== null;

  const header = (
    <View className="gap-3 pb-2">
      <BackupNudge />
      <Button title="New visit" icon={Plus} fullWidth onPress={() => router.push('/carevault/visit/new')} />
      <ReviewBanner />
      <RefillCard profileId={profileId ?? ''} />
      <QuickActions />
      <UpcomingCard items={upcoming.data ?? []} onOpen={(id) => router.push(`/carevault/visit/${id}`)} />
      {spend.data ? <MonthSpendCard spend={spend.data} /> : null}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerClassName="items-center gap-2 py-1"
      >
        {TYPE_CHIPS.map((c) => (
          <Chip
            key={c.label}
            label={c.label}
            selected={docType === c.value}
            onPress={() => setDocType(c.value)}
          />
        ))}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Filters${active ? `, ${active} active` : ''}`}
          onPress={() => setFilterOpen(true)}
          className={`min-h-10 flex-row items-center gap-1.5 rounded-full border px-4 ${
            active
              ? 'border-accent bg-accent-soft dark:bg-teal-950'
              : 'border-neutral-300 dark:border-neutral-700'
          }`}
        >
          <SlidersHorizontal size={16} color={active ? colors.accent : colors.muted} />
          <Text
            className={`text-base ${active ? 'font-semibold text-accent' : 'text-neutral-800 dark:text-neutral-200'}`}
          >
            {active ? `Filters (${active})` : 'Filters'}
          </Text>
        </Pressable>
      </ScrollView>
    </View>
  );

  return (
    <View className="flex-1 bg-white dark:bg-neutral-950" style={{ paddingTop: insets.top }}>
      <View className="flex-row items-center justify-between px-4 pb-2 pt-3">
        <View className="flex-1 gap-0.5 pr-3">
          <Text className="text-sm text-neutral-500 dark:text-neutral-400">{greeting()}</Text>
          <ProfileSwitcher />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={strings.common.search}
          onPress={() => router.push('/carevault/search')}
          className="h-12 w-12 items-center justify-center rounded-full bg-neutral-100 dark:bg-neutral-800"
        >
          <Search size={22} color={colors.text} />
        </Pressable>
      </View>

      <FlashList
        data={rows}
        keyExtractor={(r) => r.key}
        getItemType={(r) => r.kind}
        refreshing={visits.loading}
        onRefresh={() => {
          visits.refresh();
          upcoming.refresh();
          spend.refresh();
        }}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 100 }}
        ListHeaderComponent={header}
        renderItem={({ item }) =>
          item.kind === 'header' ? (
            <Text
              accessibilityRole="header"
              className="pb-2 pt-4 text-sm font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400"
            >
              {item.label}
            </Text>
          ) : (
            <View className="pb-3">
              <VisitRow visit={item.visit} onPress={() => router.push(`/carevault/visit/${item.visit.id}`)} />
            </View>
          )
        }
        ListEmptyComponent={
          visits.loading ? null : hasAnyVisits ? (
            <EmptyState icon={FileText} title="No visits match" body="Try clearing the filters." />
          ) : (
            <EmptyState
              icon={FileText}
              title={strings.empty.noVisitsTitle}
              body={strings.empty.noVisitsBody}
              actionLabel={strings.empty.addFirstVisit}
              onAction={() => router.push('/carevault/visit/new')}
            />
          )
        }
      />

      <FilterSheet
        visible={filterOpen}
        onClose={() => setFilterOpen(false)}
        value={filters}
        onChange={setFilters}
      />
    </View>
  );
}
