import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { FONTS, useTheme } from '@/expense/theme';
import { Chip, Field, Label, T } from '@/expense/ui';
import type { AccountItem } from '@/expense/accountsDb';
import { dayText, firstMonth, nextDate } from '@/expense/autoLogic';
import { prettyDate, todayStr } from '@/expense/dates';
import { fmtMoney } from '@/expense/stats';

export interface SipDraft {
  on: boolean;
  amount: string;
  day: string;
  /** The bank it is paid from. */
  bankId: string | null;
}

export const emptySip: SipDraft = { on: false, amount: '', day: '1', bankId: null };

const DAYS = [1, 5, 10, 15, 20, 25, 28, 31];
const bankLabel = (a: AccountItem) => (a.institution || '').trim() || a.name;

/** What is still missing for a SIP to be saved, or null when it is ready (or off). */
export function sipProblem(sip: SipDraft, hasBank: boolean): string | null {
  if (!sip.on) return null;
  const amount = parseFloat(sip.amount.replace(/,/g, ''));
  const day = parseInt(sip.day, 10);
  if (!Number.isFinite(amount) || amount <= 0) return 'Enter the SIP amount.';
  if (!Number.isInteger(day) || day < 1 || day > 31) return 'Pick a day from 1 to 31.';
  if (!hasBank) return 'Pick the bank the SIP is paid from.';
  return null;
}

/**
 * The monthly SIP section of a stock's screen: an amount, a day of the month
 * and the bank it comes out of. Each month on that day the bank goes down and
 * this stock's value and invested amount go up by the same.
 */
export function StockSipFields({
  value,
  onChange,
  banks,
  startYm,
  lastYm,
}: {
  value: SipDraft;
  onChange: (next: SipDraft) => void;
  banks: AccountItem[];
  /** For a SIP already saved: where it has got to. */
  startYm?: string;
  lastYm?: string | null;
}) {
  const { c } = useTheme();
  const amount = parseFloat(value.amount.replace(/,/g, ''));
  const day = parseInt(value.day, 10);
  const bank = banks.find((b) => b.id === value.bankId) ?? (banks.length === 1 ? banks[0] : null);
  const today = todayStr();
  const dayOk = Number.isInteger(day) && day >= 1 && day <= 31;
  const next = dayOk ? nextDate({ startYm: startYm ?? firstMonth(day, today), lastYm: lastYm ?? null, day, today }) : null;

  return (
    <View style={{ marginBottom: 20 }}>
      <Pressable
        onPress={() => onChange({ ...value, on: !value.on })}
        accessibilityRole="switch"
        accessibilityState={{ checked: value.on }}
        style={({ pressed }) => [styles.toggle, { opacity: pressed ? 0.6 : 1 }]}
      >
        <View style={[styles.box, { borderColor: value.on ? c.accent : c.border, backgroundColor: value.on ? c.accent : 'transparent' }]}>
          {value.on ? <Ionicons name="checkmark" size={16} color={c.inkText} /> : null}
        </View>
        <View style={{ flex: 1 }}>
          <T size={15} weight="600">Monthly SIP</T>
          <T size={13} sub>Put money into this every month on a day you choose.</T>
        </View>
      </Pressable>

      {value.on ? (
        <View style={{ marginTop: 12 }}>
          <Field
            label="SIP amount each month (₹)"
            value={value.amount}
            onChangeText={(t) => onChange({ ...value, amount: t })}
            placeholder="0"
            keyboardType="decimal-pad"
            style={styles.money}
            containerStyle={{ marginBottom: 12 }}
          />

          <Label>Day of the month</Label>
          <View style={styles.chipRow}>
            {DAYS.map((n) => (
              <Chip key={n} label={n === 31 ? 'Last day' : String(n)} active={day === n} onPress={() => onChange({ ...value, day: String(n) })} />
            ))}
          </View>
          <Field
            value={value.day}
            onChangeText={(t) => onChange({ ...value, day: t.replace(/[^0-9]/g, '').slice(0, 2) })}
            placeholder="Any day 1–31"
            keyboardType="number-pad"
            containerStyle={{ marginBottom: 4 }}
          />
          {dayOk ? <T size={13} sub style={{ marginBottom: 12 }}>{dayText(day)}</T> : null}

          <Label>Paid from which bank</Label>
          {banks.length > 0 ? (
            <View style={styles.chipRow}>
              {banks.map((b) => (
                <Chip key={b.id} label={bankLabel(b)} active={bank?.id === b.id} onPress={() => onChange({ ...value, bankId: b.id })} />
              ))}
            </View>
          ) : (
            <T size={13} sub>No bank account saved yet. Add one in Net worth first.</T>
          )}

          {amount > 0 && dayOk && bank ? (
            <T size={13} style={{ color: c.accent, marginTop: 8 }}>
              {`${next === today ? 'Starting today' : next ? `Starting ${prettyDate(next)}` : 'Starting soon'} and every month after, ${fmtMoney(amount, '₹')} goes from ${bankLabel(bank)} into this stock. The bank goes down and this goes up; it is not counted as spending.`}
            </T>
          ) : null}
          <T size={12} sub style={{ marginTop: 6 }}>
            If the day has already passed this month, it starts next month. Turn it off here to stop it; what it already added stays in your history.
          </T>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 6 },
  box: { width: 24, height: 24, borderRadius: 7, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 6 },
  money: { fontFamily: FONTS.monoMedium, fontSize: 18 },
});
