import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { KeyboardLift } from '@/components/KeyboardLift';
import { RecurrencePicker } from '@/components/RecurrencePicker';
import { FONTS, useTheme } from '@/expense/theme';
import { ActionBar, Chip, Field, Label, T } from '@/expense/ui';
import { listRecurringBanks, updateRecurring, type Recurring } from '@/expense/db';
import type { AccountItem } from '@/expense/accountsDb';
import { nextBillDate } from '@/expense/autoLogic';
import { todayStr } from '@/expense/dates';


const bankLabel = (a: AccountItem) => (a.institution || '').trim() || a.name;

interface Props {
  visible: boolean;
  bill: Recurring | null;
  banks: AccountItem[];
  onClose: () => void;
  onSaved: () => void;
  onDelete: (bill: Recurring) => void;
}

/**
 * Change a recurring bill: the amount, the day, the bank, and how often it repeats. A policy that
 * moves from monthly to yearly (or the other way) is changed here: pick the new "Repeats", the month
 * the next payment is due, and the new amount. What was already added stays in your history.
 */
export function RecurringEditModal({ visible, bill, banks, onClose, onSaved, onDelete }: Props) {
  const { c } = useTheme();
  const [note, setNote] = useState('');
  const [amount, setAmount] = useState('');
  const [day, setDay] = useState('1');
  const [every, setEvery] = useState(1);
  const [anchorYm, setAnchorYm] = useState(todayStr().slice(0, 7));
  const [bankId, setBankId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Remount the picker (its "Other" box) for each bill opened.
  const [pickerKey, setPickerKey] = useState(0);

  useEffect(() => {
    if (!visible || !bill) return;
    const today = todayStr();
    setNote(bill.note);
    setAmount(String(bill.amount));
    setDay(String(bill.day));
    const e = bill.every_months ?? 1;
    setEvery(e);
    // The month shown is the next one it falls due in its pattern (this month if its day is still ahead).
    setAnchorYm(nextBillDate({ day: bill.day, today, every: e, anchorYm: bill.anchor_ym }).slice(0, 7));
    setBankId(null);
    void listRecurringBanks().then((m) => setBankId(m[bill.id] ?? null));
    setPickerKey((k) => k + 1);
  }, [visible, bill]);

  const parsed = parseFloat(amount.replace(/,/g, ''));
  const d = parseInt(day, 10);
  const valid = Number.isFinite(parsed) && parsed > 0 && Number.isInteger(d) && d >= 1 && d <= 31 && every >= 1;

  const save = async () => {
    if (!bill || !valid || saving) return;
    setSaving(true);
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      await updateRecurring(bill.id, { amount: Math.round(parsed * 100) / 100, day: d, note: note.trim(), every, nextYm: anchorYm, bankId });
      onSaved();
      onClose();
    } catch (err) {
      console.warn('Could not save the bill:', err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardLift style={styles.backdrop}>
        <Pressable style={[styles.sheet, { backgroundColor: c.bg, borderColor: c.line }]} onPress={(e) => e.stopPropagation()}>
          <ActionBar title="Change bill" onCancel={onClose} actions={[{ label: saving ? 'Saving…' : 'Save', primary: true, onPress: save, disabled: !valid || saving }]} />
          <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
            <Field label="Title" value={note} onChangeText={setNote} placeholder="e.g. PLI premium" containerStyle={{ marginBottom: 12 }} />
            <Field
              label="Amount each time (₹)"
              value={amount}
              onChangeText={setAmount}
              placeholder="0"
              keyboardType="decimal-pad"
              style={styles.money}
              containerStyle={{ marginBottom: 4 }}
            />
            <T size={13} sub style={{ marginBottom: 14 }}>
              If you change how often it repeats, change the amount too: for example a ₹1,000 monthly premium becomes ₹12,000 yearly.
            </T>
            <Field
              label="Day of the month"
              value={day}
              onChangeText={(t) => setDay(t.replace(/[^0-9]/g, '').slice(0, 2))}
              placeholder="1 to 31"
              keyboardType="number-pad"
              containerStyle={{ marginBottom: 14 }}
            />

            <RecurrencePicker key={pickerKey} every={every} onEvery={setEvery} anchorYm={anchorYm} onAnchor={setAnchorYm} day={d} today={todayStr()} />

            {banks.length > 0 ? (
              <View style={{ marginTop: 16 }}>
                <Label>Paid from which bank</Label>
                <View style={styles.chips}>
                  {banks.map((b) => (
                    <Chip key={b.id} label={bankLabel(b)} active={bankId === b.id} onPress={() => setBankId(bankId === b.id ? null : b.id)} />
                  ))}
                </View>
                <T size={13} sub style={{ marginTop: 2 }}>{bankId ? 'The amount is taken from this bank each time.' : 'No bank picked, so no balance changes.'}</T>
              </View>
            ) : null}

            <T size={12} sub style={{ marginTop: 16, lineHeight: 17 }}>
              Payments already added stay in your history. Only what is added from now on follows the new schedule.
            </T>

            {bill ? (
              <Pressable onPress={() => { onClose(); onDelete(bill); }} accessibilityRole="button" style={({ pressed }) => [styles.del, { opacity: pressed ? 0.6 : 1 }]}>
                <T size={16} weight="700" style={{ color: c.danger }}>Stop and remove this bill</T>
              </Pressable>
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
  chips: { flexDirection: 'row', flexWrap: 'wrap' },
  money: { fontFamily: FONTS.monoMedium, fontSize: 20 },
  del: { minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: 10 },
});
