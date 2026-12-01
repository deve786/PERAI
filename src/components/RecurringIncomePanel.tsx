import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { AutoEntryModal } from '@/components/AutoEntryModal';
import { listAccounts, type AccountItem } from '@/expense/accountsDb';
import { listAutoEntries, refreshAutoEntries, type AutoEntry } from '@/expense/autoEntriesDb';
import { dayText, nextDate } from '@/expense/autoLogic';
import { prettyDate, todayStr } from '@/expense/dates';
import { fmtMoney } from '@/expense/stats';
import { useTheme } from '@/expense/theme';
import { Empty, ListCard, PillButton, Row, T } from '@/expense/ui';

const bankLabel = (a: AccountItem | undefined) => (a ? (a.institution || '').trim() || a.name : null);

/**
 * The Income tab of the Recurring screen: a salary or rent that arrives on the
 * same day every month. It is added as income and raises the bank it lands in.
 */
export function RecurringIncomePanel() {
  const { c } = useTheme();
  const [entries, setEntries] = useState<AutoEntry[]>([]);
  const [accounts, setAccounts] = useState<AccountItem[]>([]);
  const [editing, setEditing] = useState<AutoEntry | null>(null);
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      // Anything due is added before the list is drawn.
      await refreshAutoEntries();
      const [es, accs] = await Promise.all([listAutoEntries(), listAccounts()]);
      setEntries(es.filter((e) => e.kind === 'income'));
      setAccounts(accs);
    } catch (err) {
      console.warn('Could not load recurring income:', err);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const today = todayStr();
  const byId = new Map(accounts.map((a) => [a.id, a]));

  return (
    <View style={{ gap: 12 }}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <T size={13} sub style={{ flex: 1, lineHeight: 18, marginRight: 12 }}>
          Added as income on the day you choose each month, when you open the app. If you did not open it for a while, it catches up.
        </T>
        <PillButton label="+ Add" tone={c.accent} onPress={() => { setEditing(null); setOpen(true); }} />
      </Row>

      {entries.length === 0 ? (
        <Empty icon="wallet-outline" title="No recurring income yet" hint="Add your salary or rent received, and the bank it lands in." />
      ) : (
        <ListCard>
          {entries.map((e) => {
            const bank = bankLabel(byId.get(e.account_id ?? ''));
            const next = nextDate({ startYm: e.start_ym, lastYm: e.last_ym, day: e.day, today });
            const paused = e.active !== 1;
            return (
              <Pressable
                key={e.id}
                onPress={() => { setEditing(e); setOpen(true); }}
                accessibilityRole="button"
                style={({ pressed }) => [styles.row, { borderBottomColor: c.line, opacity: pressed ? 0.6 : paused ? 0.65 : 1 }]}
              >
                <View style={[styles.tile, { backgroundColor: c.accentSoft }]}>
                  <Ionicons name="wallet-outline" size={18} color={c.accent} />
                </View>
                <View style={{ flex: 1, gap: 1 }}>
                  <T size={16} weight="700" numberOfLines={1}>{e.name}</T>
                  <T size={13} sub numberOfLines={2}>{dayText(e.day)}{bank ? ` · into ${bank}` : ''}</T>
                  <T size={13} style={{ color: paused ? c.sub : c.accent }}>{paused ? 'Paused' : `Next: ${prettyDate(next)}`}</T>
                </View>
                <T size={15} weight="600" tabular>{fmtMoney(e.amount, '₹')}</T>
              </Pressable>
            );
          })}
        </ListCard>
      )}

      <AutoEntryModal visible={open} item={editing} onClose={() => setOpen(false)} onSaved={load} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 66, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  tile: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
});
