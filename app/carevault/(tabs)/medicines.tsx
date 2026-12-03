import { useRouter } from 'expo-router';
import { Pill, Plus, Trash2 } from 'lucide-react-native';
import { addDays, format, startOfDay, subDays } from 'date-fns';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Card, EmptyState, Input, PickerSheet, SegmentedControl } from '@cv/components/ui';
import { useDb } from '@cv/db/DbProvider';
import type { DoseLog, Medicine } from '@cv/db/schema';
import { useDbQuery } from '@cv/db/useDbQuery';
import { useCurrentProfile } from '@cv/features/profiles/hooks';
import { ProfileSwitcher } from '@cv/features/profiles/components/ProfileSwitcher';
import { DoseRow } from '@cv/features/medicines/components/DoseRow';
import { SLOT_LABEL, SLOT_ORDER } from '@cv/features/medicines/dosePlan';
import {
  handleDoseAction,
  maybeNotifyRefill,
  rescheduleDoseNotifications,
} from '@cv/features/medicines/doseNotifications';
import {
  addStock,
  deleteMedicine,
  restoreMedicine,
  adherenceFor,
  listDosesForDay,
  listMedicines,
  logSosDose,
  markDose,
  setMedicineStatus,
} from '@cv/features/medicines/queries';
import { daysOfStockLeft, unitsPerDay } from '@cv/features/medicines/stock';
import { confirmAsync } from '@cv/lib/confirm';
import { todayIso } from '@cv/lib/dates';
import { toast } from '@cv/store/toast';

type Tab = 'today' | 'current' | 'past';

const clock = (iso: string): string => format(new Date(iso), 'h:mm a');

export default function MedicinesScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const db = useDb();
  const profile = useCurrentProfile();
  const profileId = profile?.id ?? '';
  const [tab, setTab] = useState<Tab>('today');

  // Top up the rolling schedule and create today's dose rows whenever this tab opens.
  useEffect(() => {
    void rescheduleDoseNotifications(db);
  }, [db]);

  return (
    <View className="flex-1 bg-neutral-50 dark:bg-neutral-950" style={{ paddingTop: insets.top }}>
      <View className="flex-row items-center justify-between px-4 pb-2 pt-4">
        <Text
          accessibilityRole="header"
          className="text-2xl font-bold text-neutral-900 dark:text-neutral-50"
        >
          Medicines
        </Text>
        <ProfileSwitcher />
      </View>
      <View className="px-4 pb-2">
        <SegmentedControl
          value={tab}
          onChange={setTab}
          options={[
            { value: 'today', label: 'Today' },
            { value: 'current', label: 'Current' },
            { value: 'past', label: 'Past' },
          ]}
        />
      </View>
      {!profileId ? null : tab === 'today' ? (
        <TodayView profileId={profileId} />
      ) : (
        <MedicineList
          profileId={profileId}
          which={tab}
          onAdd={() => router.push('/carevault/medicine/new')}
        />
      )}
    </View>
  );
}

// ------------------------------------------------------------------- Today

function TodayView({ profileId }: { profileId: string }) {
  const db = useDb();
  const router = useRouter();
  const today = todayIso();
  const doses = useDbQuery((d) => listDosesForDay(d, profileId, today), [profileId, today]);
  const sos = useDbQuery(
    async (d) =>
      (await listMedicines(d, profileId, 'current')).filter(
        (m) => m.isSos && m.status === 'active',
      ),
    [profileId],
  );
  const week = useDbQuery(
    (d) =>
      adherenceFor(
        d,
        null,
        profileId,
        startOfDay(subDays(new Date(), 6)),
        addDays(startOfDay(new Date()), 1),
      ),
    [profileId],
  );
  const month = useDbQuery(
    (d) =>
      adherenceFor(
        d,
        null,
        profileId,
        startOfDay(subDays(new Date(), 29)),
        addDays(startOfDay(new Date()), 1),
      ),
    [profileId],
  );
  const dots = useDbQuery(
    async (d) => {
      const out: { day: string; state: 'all' | 'some' | 'none' }[] = [];
      for (let i = 6; i >= 0; i--) {
        const from = startOfDay(subDays(new Date(), i));
        const a = await adherenceFor(d, null, profileId, from, addDays(from, 1));
        out.push({
          day: format(from, 'EEEEE'),
          state: a.total === 0 ? 'none' : a.taken === a.total ? 'all' : 'some',
        });
      }
      return out;
    },
    [profileId],
  );

  const [menu, setMenu] = useState<{ log: DoseLog; medicine: Medicine } | null>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const doseRows = doses.data;
  const groups = useMemo(() => {
    const byTime = new Map<string, NonNullable<typeof doseRows>>();
    for (const row of doseRows ?? []) {
      const list = byTime.get(row.log.scheduledAt) ?? [];
      list.push(row);
      byTime.set(row.log.scheduledAt, list);
    }
    return [...byTime.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [doseRows]);

  const take = async (logId: string) => {
    const r = await markDose(db, logId, 'taken');
    if (r) await maybeNotifyRefill(r.medicine, r.before, r.after);
  };

  if ((doses.data?.length ?? 0) === 0 && (sos.data?.length ?? 0) === 0) {
    return (
      <EmptyState
        icon={Pill}
        title="No medicines yet"
        body="Scan a prescription or add one manually."
        actionLabel="Add medicine"
        onAction={() => router.push('/carevault/medicine/new')}
      />
    );
  }

  return (
    <ScrollView contentContainerClassName="gap-4 px-4 pb-32 pt-2">
      <Card>
        <Text className="text-base font-semibold text-neutral-900 dark:text-neutral-50">
          Doses taken
        </Text>
        <Text className="text-sm text-neutral-600 dark:text-neutral-400">
          This week {week.data?.percent ?? '–'}% · This month {month.data?.percent ?? '–'}%
        </Text>
        <View className="mt-2 flex-row justify-between">
          {(dots.data ?? []).map((d, i) => (
            <View key={i} className="items-center gap-1">
              <View
                className={`h-6 w-6 rounded-full ${d.state === 'all' ? 'bg-green-500' : d.state === 'some' ? 'bg-amber-500' : 'bg-neutral-300 dark:bg-neutral-700'}`}
              />
              <Text className="text-xs text-neutral-500">{d.day}</Text>
            </View>
          ))}
        </View>
      </Card>

      {groups.map(([at, rows]) => {
        const slot = rows[0].log.slot ?? '';
        const label = (SLOT_ORDER as string[]).includes(slot)
          ? SLOT_LABEL[slot as keyof typeof SLOT_LABEL]
          : 'Medicines';
        const allDone = rows.every((r) => r.log.status === 'taken');
        const isCollapsed = collapsed[at] ?? allDone;
        return (
          <View key={at} className="gap-2">
            <Pressable
              accessibilityRole="button"
              onPress={() => setCollapsed((c) => ({ ...c, [at]: !isCollapsed }))}
              className="min-h-12 flex-row items-center justify-between"
            >
              <Text className="text-xl font-bold text-neutral-900 dark:text-neutral-50">
                {label} · {clock(at)}
              </Text>
              <Text className="text-base text-neutral-500">
                {allDone ? 'All taken ✓' : isCollapsed ? 'Show' : ''}
              </Text>
            </Pressable>
            {isCollapsed
              ? null
              : rows.map(({ log, medicine }) => (
                  <DoseRow
                    key={log.id}
                    medicine={medicine}
                    status={log.status}
                    onTaken={() => void take(log.id)}
                    onUndo={() => void markDose(db, log.id, 'pending')}
                    onMore={() => setMenu({ log, medicine })}
                  />
                ))}
          </View>
        );
      })}

      {(sos.data?.length ?? 0) > 0 ? (
        <View className="gap-2">
          <Text className="text-xl font-bold text-neutral-900 dark:text-neutral-50">As needed</Text>
          {sos.data!.map((m) => (
            <Card key={m.id} className="flex-row items-center justify-between gap-3">
              <View className="flex-1">
                <Text className="text-lg font-semibold text-neutral-900 dark:text-neutral-50">
                  {m.name}
                </Text>
                {m.instructions ? (
                  <Text className="text-sm text-neutral-500">{m.instructions}</Text>
                ) : null}
              </View>
              <Button
                title="Took it now"
                onPress={async () => {
                  const r = await logSosDose(db, m.id);
                  toast.success(`${m.name} logged`);
                  if (r) await maybeNotifyRefill(m, r.before, r.after);
                }}
              />
            </Card>
          ))}
        </View>
      ) : null}

      <Text className="text-center text-sm text-neutral-500 dark:text-neutral-400">
        Always follow your doctor’s instructions. Check every medicine against your prescription.
      </Text>

      <PickerSheet
        visible={menu !== null}
        onClose={() => setMenu(null)}
        title={menu?.medicine.name ?? ''}
        options={[
          { id: 'skip', label: 'Skip this dose' },
          { id: 'snooze', label: 'Snooze 15 minutes' },
          { id: 'undo', label: 'Mark as not taken' },
        ]}
        onPick={(id) => {
          const m = menu;
          setMenu(null);
          if (!m) return;
          if (id === 'skip') void markDose(db, m.log.id, 'skipped');
          if (id === 'undo') void markDose(db, m.log.id, 'pending');
          if (id === 'snooze')
            void handleDoseAction(db, 'snooze', { profileId, at: m.log.scheduledAt }).then(() =>
              toast.info('Reminder in 15 minutes'),
            );
        }}
      />
    </ScrollView>
  );
}

// -------------------------------------------------------------- Current / Past

function MedicineList({
  profileId,
  which,
  onAdd,
}: {
  profileId: string;
  which: 'current' | 'past';
  onAdd: () => void;
}) {
  const db = useDb();
  const router = useRouter();
  const list = useDbQuery((d) => listMedicines(d, profileId, which), [profileId, which]);
  const [q, setQ] = useState('');
  const [menu, setMenu] = useState<Medicine | null>(null);
  const items = (list.data ?? []).filter(
    (m) =>
      !q.trim() ||
      `${m.name} ${m.genericName ?? ''}`.toLowerCase().includes(q.trim().toLowerCase()),
  );

  const remove = async (m: Medicine) => {
    if (
      !(await confirmAsync(
        `Delete ${m.name}?`,
        'Its reminders stop and it is removed from your lists. You can undo right after.',
        'Delete',
        true,
      ))
    )
      return;
    await deleteMedicine(db, m.id);
    await rescheduleDoseNotifications(db);
    toast.withAction(`${m.name} deleted`, 'Undo', () => {
      void restoreMedicine(db, m.id).then(() => rescheduleDoseNotifications(db));
    });
  };

  const change = async (m: Medicine, status: Parameters<typeof setMedicineStatus>[2]) => {
    await setMedicineStatus(db, m.id, status);
    await rescheduleDoseNotifications(db);
  };

  return (
    <ScrollView
      contentContainerClassName="gap-3 px-4 pb-32 pt-2"
      keyboardShouldPersistTaps="handled"
    >
      {which === 'past' ? (
        <Input
          placeholder="Search past medicines (e.g. Azithromycin)"
          value={q}
          onChangeText={setQ}
          accessibilityLabel="Search past medicines"
        />
      ) : (
        <Button title="Add medicine" icon={Plus} onPress={onAdd} fullWidth />
      )}
      {items.length === 0 ? (
        <EmptyState
          icon={Pill}
          title={which === 'current' ? 'No medicines yet' : 'Nothing here'}
          body={
            which === 'current'
              ? 'Scan a prescription or add one manually.'
              : 'Finished medicines appear here.'
          }
        />
      ) : null}
      {items.map((m) => {
        const perDay = unitsPerDay(m.timesPerDay, m.doseAmount);
        const left = daysOfStockLeft(m.stockCount, perDay);
        const daysLeft = m.endDate
          ? Math.max(
              0,
              Math.round(
                (new Date(`${m.endDate}T00:00:00`).getTime() - startOfDay(new Date()).getTime()) /
                  86_400_000,
              ) + 1,
            )
          : null;
        return (
          <Card key={m.id} onPress={() => setMenu(m)} className="gap-1">
            <View className="flex-row items-start justify-between gap-2">
              <Text className="flex-1 text-lg font-semibold text-neutral-900 dark:text-neutral-50">
                {m.name}
                {m.status === 'paused' ? ' (paused)' : ''}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Delete ${m.name}`}
                onPress={() => void remove(m)}
                className="-mr-2 -mt-2 h-12 w-12 items-center justify-center"
              >
                <Trash2 size={22} color="#DC2626" />
              </Pressable>
            </View>
            <Text className="text-base text-neutral-600 dark:text-neutral-400">
              {[m.strength, m.frequencyPattern, m.isSos ? 'As needed' : null]
                .filter(Boolean)
                .join(' · ')}
            </Text>
            {which === 'current' && daysLeft !== null ? (
              <Text className="text-sm text-neutral-500">
                {daysLeft} day{daysLeft === 1 ? '' : 's'} left
              </Text>
            ) : null}
            {which === 'current' && m.stockCount !== null ? (
              <Text
                className={`text-sm ${left !== null && left <= m.refillAlertDays ? 'text-red-600' : 'text-neutral-500'}`}
              >
                Stock: {m.stockCount}
                {left !== null ? ` (about ${left} day${left === 1 ? '' : 's'})` : ''}
              </Text>
            ) : null}
            {which === 'past' && m.endDate ? (
              <Text className="text-sm text-neutral-500">Ended {m.endDate}</Text>
            ) : null}
          </Card>
        );
      })}
      <PickerSheet
        visible={menu !== null}
        onClose={() => setMenu(null)}
        title={menu?.name ?? ''}
        options={[
          { id: 'edit', label: 'Edit' },
          ...(menu?.visitId ? [{ id: 'visit', label: 'Open the visit' }] : []),
          ...(menu && which === 'current'
            ? [
                {
                  id: menu.status === 'paused' ? 'resume' : 'pause',
                  label: menu.status === 'paused' ? 'Resume' : 'Pause',
                },
                { id: 'complete', label: 'Mark completed' },
                { id: 'stop', label: 'Stop' },
                { id: 'refill', label: 'Refilled (+10)' },
              ]
            : [{ id: 'resume', label: 'Start again' }]),
          { id: 'delete', label: 'Delete this medicine' },
        ]}
        onPick={(id) => {
          const m = menu;
          setMenu(null);
          if (!m) return;
          if (id === 'edit') router.push(`/carevault/medicine/${m.id}`);
          if (id === 'visit' && m.visitId) router.push(`/carevault/visit/${m.visitId}`);
          if (id === 'pause') void change(m, 'paused');
          if (id === 'resume') void change(m, 'active');
          if (id === 'complete') void change(m, 'completed');
          if (id === 'stop') void change(m, 'stopped');
          if (id === 'refill') void addStock(db, m.id, 10).then(() => toast.success('Added 10'));
          if (id === 'delete') void remove(m);
        }}
      />
    </ScrollView>
  );
}
