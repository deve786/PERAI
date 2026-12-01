import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { KeyboardLift } from '@/components/KeyboardLift';
import { FONTS, useTheme } from '@/expense/theme';
import { ActionBar, Chip, Field, Label, T } from '@/expense/ui';
import { listAccounts, type AccountItem } from '@/expense/accountsDb';
import { deleteAutoEntry, refreshAutoEntries, saveAutoEntry, setAutoActive, type AutoEntry } from '@/expense/autoEntriesDb';
import { autoProblem, dayText, firstMonth, nextDate } from '@/expense/autoLogic';
import { prettyDate, todayStr } from '@/expense/dates';
import { fmtMoney } from '@/expense/stats';

const DAYS = [1, 5, 10, 15, 20, 25, 28, 31];

interface Props {
  visible: boolean;
  /** The entry being changed, or null for a new one. */
  item: AutoEntry | null;
  onClose: () => void;
  onSaved: () => void;
}

const bankLabel = (a: AccountItem) => (a.institution || '').trim() || a.name;

/**
 * Set up an income the app adds by itself each month, such as a salary landing
 * in a bank. (An SIP is set up on the stock itself, in the account screen.)
 */
export function AutoEntryModal({ visible, item, onClose, onSaved }: Props) {
  const { c } = useTheme();
  const [accounts, setAccounts] = useState<AccountItem[]>([]);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [day, setDay] = useState('1');
  const [bankId, setBankId] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    listAccounts().then(setAccounts).catch(() => setAccounts([]));
    setName(item ? item.name : 'Salary');
    setAmount(item ? String(item.amount) : '');
    setDay(item ? String(item.day) : '1');
    setBankId(item?.account_id ?? null);
    setNote(item?.note ?? '');
  }, [visible, item]);

  const banks = accounts.filter((a) => a.type === 'bank');
  // A lone bank is the obvious choice for a new entry.
  // '' means you chose no bank (allowed for income).
  const bank = bankId === '' ? null : banks.find((b) => b.id === bankId) ?? (!item && banks.length === 1 ? banks[0] : null);
  const parsed = parseFloat(amount.replace(/,/g, ''));
  const d = parseInt(day, 10);
  const problem = autoProblem({ kind: 'income', amount: parsed, day: d, hasBank: !!bank, hasFund: false });
  const title = name.trim();
  const canSave = !saving && !problem && !!title;
  const today = todayStr();
  const next = Number.isInteger(d) && d >= 1 && d <= 31
    ? nextDate({ startYm: item?.start_ym ?? firstMonth(d, today), lastYm: item?.last_ym ?? null, day: d, today })
    : null;

  const startText = next ? (next === today ? 'Starting today' : `Starting ${prettyDate(next)}`) : 'Starting on the chosen day';

  const save = async () => {
    if (!canSave) return;
    setSaving(true);
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      await saveAutoEntry({
        id: item?.id,
        kind: 'income',
        name: title || 'Salary',
        amount: parsed,
        day: d,
        account_id: bank?.id ?? null,
        note,
      });
      // Due today? It is added now, not at the next opening of the app.
      await refreshAutoEntries();
      onSaved();
      onClose();
    } catch (err) {
      console.warn('Could not save the automatic entry:', err);
    } finally {
      setSaving(false);
    }
  };

  const togglePause = async () => {
    if (!item) return;
    await setAutoActive(item.id, item.active !== 1);
    onSaved();
    onClose();
  };

  const remove = async () => {
    if (!item) return;
    await deleteAutoEntry(item.id);
    onSaved();
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardLift style={styles.backdrop}>
        <Pressable style={[styles.sheet, { backgroundColor: c.bg, borderColor: c.line }]} onPress={(e) => e.stopPropagation()}>
          <ActionBar
            title={item ? 'Edit recurring income' : 'New recurring income'}
            onCancel={onClose}
            actions={[{ label: saving ? 'Saving…' : 'Save', primary: true, onPress: save, disabled: !canSave }]}
          />
          <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
            <Field label="What is it" value={name} onChangeText={setName} placeholder="e.g. Salary, Rent received" containerStyle={{ marginBottom: 12 }} />

            <Field
              label="Amount each month (₹)"
              value={amount}
              onChangeText={setAmount}
              placeholder="0"
              keyboardType="decimal-pad"
              style={styles.money}
              containerStyle={{ marginTop: 6, marginBottom: 12 }}
            />

            <Label>Day of the month</Label>
            <View style={styles.chipRow}>
              {DAYS.map((n) => (
                <Chip key={n} label={n === 31 ? 'Last day' : String(n)} active={d === n} onPress={() => setDay(String(n))} />
              ))}
            </View>
            <Field
              value={day}
              onChangeText={(t) => setDay(t.replace(/[^0-9]/g, '').slice(0, 2))}
              placeholder="Any day 1–31"
              keyboardType="number-pad"
              containerStyle={{ marginBottom: 4 }}
            />
            {Number.isInteger(d) && d >= 1 && d <= 31 ? <T size={13} sub style={{ marginBottom: 12 }}>{dayText(d)}</T> : null}

            <Label>Into which bank</Label>
            {banks.length > 0 ? (
              <View style={styles.chipRow}>
                {banks.map((b) => (
                  <Chip
                    key={b.id}
                    label={bankLabel(b)}
                    active={bank?.id === b.id}
                    onPress={() => setBankId(bank?.id === b.id ? '' : b.id)}
                  />
                ))}
              </View>
            ) : (
              <T size={13} sub style={{ marginBottom: 12 }}>No bank account saved yet. Add one in Net worth first.</T>
            )}

            <Field label="Note (optional)" value={note} onChangeText={setNote} placeholder="e.g. Employer name" containerStyle={{ marginTop: 6 }} />

            {!problem && title ? (
              <T size={13} style={{ color: c.accent, marginBottom: 4 }}>
                {`${startText} and every month after, ${fmtMoney(parsed, '₹')} is added as ${title}${bank ? ` into ${bankLabel(bank)}, and that bank goes up` : ''}.`}
              </T>
            ) : problem && (amount || item) ? (
              <T size={13} style={{ color: c.warn }}>{problem}</T>
            ) : null}
            {!item ? (
              <T size={12} sub style={{ marginTop: 6 }}>
                If that day has already passed this month, it starts next month, so nothing is added twice if you recorded it yourself.
              </T>
            ) : null}

            {item ? (
              <View style={{ marginTop: 14 }}>
                <Pressable onPress={togglePause} accessibilityRole="button" style={({ pressed }) => [styles.btn, { opacity: pressed ? 0.6 : 1 }]}>
                  <T size={16} weight="600" style={{ color: c.accent }}>{item.active === 1 ? 'Pause' : 'Resume'}</T>
                </Pressable>
                <Pressable onPress={remove} accessibilityRole="button" style={({ pressed }) => [styles.btn, { opacity: pressed ? 0.6 : 1 }]}>
                  <T size={16} weight="700" style={{ color: c.danger }}>Stop and remove</T>
                </Pressable>
                <T size={12} sub style={{ textAlign: 'center' }}>What it already added stays in your history.</T>
              </View>
            ) : null}
          </ScrollView>
        </Pressable>
      </KeyboardLift>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 20, borderTopRightRadius: 20, borderTopWidth: 1, overflow: 'hidden', maxHeight: '92%' },
  scroll: { padding: 20, paddingBottom: 36 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 6 },
  money: { fontFamily: FONTS.monoMedium, fontSize: 20 },
  btn: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
});
