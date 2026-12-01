import React from 'react';
import { StyleSheet, View } from 'react-native';
import { FONTS, useTheme } from '@/expense/theme';
import { Chip, Field, Label, T } from '@/expense/ui';
import type { AccountItem } from '@/expense/accountsDb';
import { dayText, firstMonth, nextDate } from '@/expense/autoLogic';
import { prettyDate, todayStr } from '@/expense/dates';
import { fmtMoney } from '@/expense/stats';

export interface SipDraft {
  amount: string;
  day: string;
  /** The bank it is paid from. */
  bankId: string | null;
}

export const emptySip: SipDraft = { amount: '', day: '', bankId: null };

const bankLabel = (a: AccountItem) => (a.institution || '').trim() || a.name;

/** What is still missing for a SIP to be saved, or null when it is ready. */
export function sipProblem(sip: SipDraft, hasBank: boolean): string | null {
  const amount = parseFloat(sip.amount.replace(/,/g, ''));
  const day = parseInt(sip.day, 10);
  if (!Number.isFinite(amount) || amount <= 0) return 'Enter the SIP amount.';
  if (!Number.isInteger(day) || day < 1 || day > 31) return 'Enter the date of the month, 1 to 31.';
  if (!hasBank) return 'Pick the bank the SIP is paid from.';
  return null;
}

/**
 * A monthly SIP, kept to what it needs: the amount, the date of the month, the
 * profit so far, and the bank it comes out of. (The name is the stock's name,
 * above.) Each month on that date the bank goes down and the stock's value and
 * invested amount go up by the same.
 */
export function StockSipFields({
  value,
  onChange,
  profit,
  onProfit,
  banks,
  startYm,
  lastYm,
}: {
  value: SipDraft;
  onChange: (next: SipDraft) => void;
  /** Profit so far as typed: a minus sign means a loss. */
  profit: string;
  onProfit: (text: string) => void;
  banks: AccountItem[];
  /** For a SIP already saved: where it has got to. */
  startYm?: string;
  lastYm?: string | null;
}) {
  const { c } = useTheme();
  const amount = parseFloat(value.amount.replace(/,/g, ''));
  const day = parseInt(value.day, 10);
  const dayOk = Number.isInteger(day) && day >= 1 && day <= 31;
  const bank = banks.find((b) => b.id === value.bankId) ?? (banks.length === 1 ? banks[0] : null);
  const today = todayStr();
  const next = dayOk ? nextDate({ startYm: startYm ?? firstMonth(day, today), lastYm: lastYm ?? null, day, today }) : null;

  return (
    <View>
      <Field
        label="Amount each month (₹)"
        value={value.amount}
        onChangeText={(t) => onChange({ ...value, amount: t })}
        placeholder="0"
        keyboardType="decimal-pad"
        style={styles.money}
      />

      <Field
        label="Date of the month"
        value={value.day}
        onChangeText={(t) => onChange({ ...value, day: t.replace(/[^0-9]/g, '').slice(0, 2) })}
        placeholder="1 to 31"
        keyboardType="number-pad"
        containerStyle={{ marginBottom: dayOk ? 4 : 16 }}
      />
      {dayOk ? <T size={13} sub style={{ marginBottom: 16 }}>{dayText(day)}</T> : null}

      <Field
        label="Profit so far (₹)"
        value={profit}
        onChangeText={(t) => onProfit(t.replace(/[^0-9.\-]/g, ''))}
        placeholder="0"
        keyboardType="numbers-and-punctuation"
        style={styles.money}
        containerStyle={{ marginBottom: 4 }}
      />
      <T size={13} sub style={{ marginBottom: 16 }}>Leave empty if none. Use a minus sign for a loss.</T>

      <Label>Bank</Label>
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
        <T size={13} style={{ color: c.accent, marginTop: 8, lineHeight: 18 }}>
          {`${next === today ? 'Starting today' : next ? `Starting ${prettyDate(next)}` : 'Starting soon'} and every month after, ${fmtMoney(amount, '₹')} goes from ${bankLabel(bank)} into this SIP. The bank goes down and this goes up; it is not counted as spending.`}
        </T>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 6 },
  money: { fontFamily: FONTS.monoMedium, fontSize: 18 },
});
