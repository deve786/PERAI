import React, { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { AutoEntryModal } from '@/components/AutoEntryModal';
import { listAccounts, type AccountItem } from '@/expense/accountsDb';
import { listAutoEntries, refreshAutoEntries, type AutoEntry } from '@/expense/autoEntriesDb';
import { dayText, nextDate, type AutoKind } from '@/expense/autoLogic';
import { listRecurring } from '@/expense/db';
import { prettyDate, todayStr } from '@/expense/dates';
import { fmtMoney } from '@/expense/stats';
import { useTheme } from '@/expense/theme';
import { Empty, ListCard, PillButton, Row, Screen, T, TopBar } from '@/expense/ui';

const bankLabel = (a: AccountItem | undefined) => (a ? (a.institution || '').trim() || a.name : null);

/**
 * Everything the app adds by itself each month, in one place: a salary coming
 * in, SIPs going out to a fund, and the recurring bills (kept on their own
 * screen, linked here).
 */
export default function AutoEntriesScreen() {
  const { c } = useTheme();
  const router = useRouter();
  const [entries, setEntries] = useState<AutoEntry[]>([]);
  const [accounts, setAccounts] = useState<AccountItem[]>([]);
  const [billCount, setBillCount] = useState(0);
  const [editing, setEditing] = useState<AutoEntry | null>(null);
  const [kind, setKind] = useState<AutoKind>('income');
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      // Anything due is added before the list is drawn.
      await refreshAutoEntries();
      const [es, accs, bills] = await Promise.all([listAutoEntries(), listAccounts(), listRecurring()]);
      setEntries(es);
      setAccounts(accs);
      setBillCount(bills.length);
    } catch (err) {
      console.warn('Could not load automatic entries:', err);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const openNew = (k: AutoKind) => {
    setEditing(null);
    setKind(k);
    setOpen(true);
  };

  const today = todayStr();
  const byId = new Map(accounts.map((a) => [a.id, a]));

  const section = (title: string, k: AutoKind, hint: string) => {
    const list = entries.filter((e) => e.kind === k);
    return (
      <View style={{ gap: 8 }}>
        <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <T size={16} weight="700">{title}</T>
          <PillButton label="+ Add" tone={c.accent} onPress={() => openNew(k)} />
        </Row>
        {list.length === 0 ? (
          <T size={13} sub style={{ lineHeight: 18 }}>{hint}</T>
        ) : (
          <ListCard>
            {list.map((e) => {
              const bank = bankLabel(byId.get(e.account_id ?? ''));
              const fund = byId.get(e.target_account_id ?? '');
              const missing = e.kind === 'sip' && (!bank || !fund);
              const next = nextDate({ startYm: e.start_ym, lastYm: e.last_ym, day: e.day, today });
              const paused = e.active !== 1;
              return (
                <Pressable
                  key={e.id}
                  onPress={() => {
                    setEditing(e);
                    setKind(e.kind);
                    setOpen(true);
                  }}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.row, { borderBottomColor: c.line, opacity: pressed ? 0.6 : paused ? 0.65 : 1 }]}
                >
                  <View style={[styles.tile, { backgroundColor: c.accentSoft }]}>
                    <Ionicons name={e.kind === 'sip' ? 'trending-up-outline' : 'wallet-outline'} size={18} color={c.accent} />
                  </View>
                  <View style={{ flex: 1, gap: 1 }}>
                    <T size={16} weight="700" numberOfLines={1}>{e.kind === 'sip' ? bankLabel(fund) ?? e.name : e.name}</T>
                    <T size={13} sub numberOfLines={2}>
                      {dayText(e.day)}
                      {e.kind === 'sip' ? (bank ? ` · from ${bank}` : '') : bank ? ` · into ${bank}` : ''}
                    </T>
                    <T size={13} style={{ color: missing ? c.warn : paused ? c.sub : c.accent }}>
                      {missing ? 'Its bank or fund was removed. Edit it to carry on.' : paused ? 'Paused' : `Next: ${prettyDate(next)}`}
                    </T>
                  </View>
                  <T size={15} weight="600" tabular>{fmtMoney(e.amount, '₹')}</T>
                </Pressable>
              );
            })}
          </ListCard>
        )}
      </View>
    );
  };

  return (
    <Screen>
      <TopBar title="Automatic entries" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content}>
        <T size={14} sub style={{ lineHeight: 20 }}>
          Set it once and the app adds it every month on the day you choose, when you open the app. If you did not open it for a while, it catches up.
        </T>

        {section('Salary and income', 'income', 'A salary or rent that arrives on the same day every month. It is added as income and raises the bank it lands in.')}
        {section('SIPs', 'sip', 'A monthly investment into a fund. The bank goes down and the fund goes up by the same amount; it is not counted as spending.')}

        <View style={{ gap: 8 }}>
          <T size={16} weight="700">Bills</T>
          <Pressable
            onPress={() => router.push('/expense/recurring')}
            accessibilityRole="button"
            style={({ pressed }) => [styles.bills, { backgroundColor: c.card, borderColor: c.line, opacity: pressed ? 0.6 : 1 }]}
          >
            <Ionicons name="repeat-outline" size={20} color={c.sub} />
            <View style={{ flex: 1 }}>
              <T size={15} weight="700">Recurring bills</T>
              <T size={13} sub>
                {billCount > 0 ? `${billCount} bill${billCount === 1 ? '' : 's'} added every month. Pick a bank for each so it comes out of that balance.` : 'Rent, subscriptions and EMIs, taken from a bank each month.'}
              </T>
            </View>
            <Ionicons name="chevron-forward" size={18} color={c.faint} />
          </Pressable>
        </View>

        {entries.length === 0 ? <Empty icon="repeat-outline" title="Nothing automatic yet" hint="Add a salary or an SIP above." /> : null}
      </ScrollView>

      <AutoEntryModal visible={open} item={editing} initialKind={kind} onClose={() => setOpen(false)} onSaved={load} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 48, gap: 20 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 66, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  tile: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  bills: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, padding: 14, borderRadius: 16, borderWidth: 1 },
});
