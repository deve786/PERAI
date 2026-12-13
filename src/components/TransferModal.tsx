import React, { useEffect, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import DateTimePicker from '@react-native-community/datetimepicker';
import { KeyboardLift } from '@/components/KeyboardLift';
import { FONTS, useTheme } from '@/expense/theme';
import { ActionBar, Chip, Field, Label, T } from '@/expense/ui';
import { addDays, fromStr, prettyDate, toStr, todayStr } from '@/expense/dates';
import { listAccounts, type AccountItem } from '@/expense/accountsDb';
import { saveTransfer } from '@/expense/transfersDb';
import { transferProblem, withdrawalProblem } from '@/expense/transferLogic';
import { fmtMoney } from '@/expense/stats';

interface Props {
  visible: boolean;
  /** Account to start "from", e.g. when opened from that account. */
  initialFromId?: string | null;
  onClose: () => void;
  onSaved: () => void;
}

const label = (a: AccountItem) => {
  const bank = (a.institution || '').trim();
  return a.type === 'bank' ? (bank || a.name) : a.name;
};

/**
 * Move money between two of your own accounts: bank to bank, cash into a bank, a bank to cash.
 * The first goes down and the second goes up by the same amount, so what you own does not change
 * and nothing is counted as spending or income.
 */
export function TransferModal({ visible, initialFromId, onClose, onSaved }: Props) {
  const { c } = useTheme();
  const [accounts, setAccounts] = useState<AccountItem[]>([]);
  const [fromId, setFromId] = useState<string | null>(null);
  const [toId, setToId] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayStr());
  const [showPicker, setShowPicker] = useState(false);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setAmount('');
    setNote('');
    setDate(todayStr());
    setShowPicker(false);
    setToId(null);
    listAccounts()
      .then((all) => {
        const usable = all.filter((a) => a.type === 'bank' || a.type === 'cash');
        setAccounts(usable);
        const start = usable.find((a) => a.id === initialFromId) ?? (usable.length === 2 ? usable[0] : null);
        setFromId(start?.id ?? null);
        // With exactly two accounts the other one is the only place to send it.
        if (usable.length === 2 && start) setToId(usable.find((a) => a.id !== start.id)?.id ?? null);
      })
      .catch(() => setAccounts([]));
  }, [visible, initialFromId]);

  const from = accounts.find((a) => a.id === fromId) ?? null;
  const to = accounts.find((a) => a.id === toId) ?? null;
  const parsed = parseFloat(amount.replace(/,/g, ''));
  const problem = transferProblem({ amount: parsed, fromId, toId });
  const over = from && Number.isFinite(parsed) && parsed > 0 ? withdrawalProblem({ amount: parsed, fromBalance: from.balance }) : null;
  const today = todayStr();
  const yesterday = addDays(today, -1);

  const save = async () => {
    if (problem || !from || !to || saving) return;
    setSaving(true);
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      await saveTransfer({ kind: 'transfer', fromAccountId: from.id, toAccountId: to.id, amount: parsed, date, note });
      onSaved();
      onClose();
    } catch (err) {
      console.warn('Could not save the transfer:', err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardLift style={styles.backdrop}>
        <Pressable style={[styles.sheet, { backgroundColor: c.bg, borderColor: c.line }]} onPress={(e) => e.stopPropagation()}>
          <ActionBar
            title="Transfer money"
            onCancel={onClose}
            actions={[{ label: saving ? 'Saving…' : 'Save', primary: true, onPress: save, disabled: !!problem || saving }]}
          />
          <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
            {accounts.length < 2 ? (
              <T size={14} sub style={{ lineHeight: 20 }}>
                You need at least two accounts (banks or cash) to move money between them. Add them in Net worth first.
              </T>
            ) : (
              <>
                <Field
                  label="Amount (₹)"
                  value={amount}
                  onChangeText={setAmount}
                  placeholder="0"
                  keyboardType="decimal-pad"
                  style={styles.money}
                  containerStyle={{ marginBottom: 16 }}
                />

                <Label>From</Label>
                <View style={styles.chips}>
                  {accounts.map((a) => (
                    <Chip
                      key={a.id}
                      label={`${label(a)} · ${fmtMoney(a.balance, '₹')}`}
                      active={fromId === a.id}
                      onPress={() => {
                        setFromId(a.id);
                        if (toId === a.id) setToId(null);
                      }}
                    />
                  ))}
                </View>

                <Label style={{ marginTop: 14 }}>To</Label>
                <View style={styles.chips}>
                  {accounts.filter((a) => a.id !== fromId).map((a) => (
                    <Chip key={a.id} label={`${label(a)} · ${fmtMoney(a.balance, '₹')}`} active={toId === a.id} onPress={() => setToId(a.id)} />
                  ))}
                </View>

                <T size={13} style={{ marginTop: 8, color: from && to && !problem ? c.accent : c.sub, lineHeight: 18 }}>
                  {from && to && !problem
                    ? `${fmtMoney(parsed, '₹')} leaves ${label(from)} and goes into ${label(to)}. It is not counted as spending or income.`
                    : problem && (amount || fromId || toId)
                      ? problem
                      : 'One account goes down and the other goes up by the same amount.'}
                </T>
                {over ? <T size={13} style={{ marginTop: 4, color: c.warn }}>{over} It will still be saved.</T> : null}

                <Label style={{ marginTop: 18 }}>Date</Label>
                <View style={styles.chips}>
                  <Chip label="Today" active={date === today} onPress={() => { setDate(todayStr()); setShowPicker(false); }} />
                  <Chip label="Yesterday" active={date === yesterday} onPress={() => { setDate(addDays(todayStr(), -1)); setShowPicker(false); }} />
                  <Chip
                    label={date !== today && date !== yesterday ? prettyDate(date) : 'Pick a date'}
                    icon="calendar-outline"
                    active={date !== today && date !== yesterday}
                    onPress={() => setShowPicker((p) => !p)}
                  />
                </View>
                {showPicker ? (
                  <DateTimePicker
                    value={fromStr(date)}
                    mode="date"
                    display={Platform.OS === 'ios' ? 'inline' : 'default'}
                    onChange={(event, d) => {
                      if (Platform.OS !== 'ios') setShowPicker(false);
                      if (d && event.type !== 'dismissed') setDate(toStr(d));
                    }}
                  />
                ) : null}

                <Field label="Note (optional)" value={note} onChangeText={setNote} placeholder="e.g. Moved savings, rent money" containerStyle={{ marginTop: 14 }} />
              </>
            )}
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
  chips: { flexDirection: 'row', flexWrap: 'wrap' },
  money: { fontFamily: FONTS.monoMedium, fontSize: 20 },
});
