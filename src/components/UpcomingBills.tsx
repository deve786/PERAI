import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { daysBetween, todayStr } from '@/expense/dates';
import { nextBillDate, SHOW_BILLS_WITHIN_DAYS } from '@/expense/autoLogic';
import { fmtMoney, sum } from '@/expense/stats';
import { saveExpense, type Recurring } from '@/expense/db';
import { radius, useTheme } from '@/expense/theme';
import { Row, Section, T } from '@/expense/ui';

interface Props {
  recurring: Recurring[];
  onBillPaid?: () => void;
}

interface BillScheduleItem {
  id: string;
  note: string;
  categoryName: string;
  amount: number;
  method: string;
  dueDay: number;
  dueDateStr: string; // YYYY-MM-DD
  dueInDays: number;
  categoryId: string;
}

export function UpcomingBills({ recurring, onBillPaid }: Props) {
  const { c, symbol } = useTheme();
  const router = useRouter();
  const today = todayStr();
  const [openAnyway, setOpenAnyway] = useState(false);

  const scheduled = useMemo(() => {
    const items: BillScheduleItem[] = [];

    for (const r of recurring) {
      // The next payment by the bill's own schedule: monthly, or every few months or yearly.
      const dueDateStr = nextBillDate({ day: r.day, today, every: r.every_months, anchorYm: r.anchor_ym });
      const dueIn = daysBetween(today, dueDateStr) - 1;

      items.push({
        id: r.id,
        note: r.note || r.cat_name || 'Recurring bill',
        categoryName: r.cat_name || 'Bills',
        amount: r.amount,
        method: r.method,
        dueDay: r.day,
        dueDateStr,
        dueInDays: dueIn,
        categoryId: r.category_id,
      });
    }

    return items.sort((a, b) => a.dueInDays - b.dueInDays);
  }, [recurring, today]);

  // Bills close to payment are shown; with none close, the section stays folded until tapped.
  const soon = scheduled.filter((b) => b.dueInDays <= SHOW_BILLS_WITHIN_DAYS);
  const expanded = soon.length > 0 || openAnyway;
  const list = soon.length > 0 ? soon : scheduled;

  const handlePayNow = async (bill: BillScheduleItem) => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      await saveExpense({
        amount: bill.amount,
        category_id: bill.categoryId,
        date: today,
        note: bill.note,
        notes: `Paid early from upcoming bills (${bill.dueDateStr})`,
        method: bill.method || 'UPI',
        user_tag: '',
      });
      onBillPaid?.();
    } catch (err) {
      console.warn('Could not record bill payment:', err);
    }
  };

  if (scheduled.length === 0) {
    return null;
  }

  const shown = list.slice(0, 4);
  const totalUpcoming = sum(list);

  if (!expanded) {
    const first = scheduled[0];
    const when = first.dueInDays === 1 ? 'tomorrow' : `in ${first.dueInDays} days`;
    return (
      <Pressable
        onPress={() => setOpenAnyway(true)}
        accessibilityRole="button"
        accessibilityState={{ expanded: false }}
        accessibilityLabel={`Upcoming bills. Next: ${first.note} ${when}. Show`}
        style={({ pressed }) => [styles.folded, { backgroundColor: c.card, borderColor: c.line, opacity: pressed ? 0.8 : 1 }]}
      >
        <Ionicons name="calendar-outline" size={18} color={c.sub} />
        <View style={{ flex: 1 }}>
          <T size={14} weight="600">Upcoming bills</T>
          <T size={12} sub numberOfLines={1}>
            None due within {SHOW_BILLS_WITHIN_DAYS} days · next: {first.note} {when}
          </T>
        </View>
        <Ionicons name="chevron-down" size={18} color={c.sub} />
      </Pressable>
    );
  }

  return (
    <View>
      <Section
        title="Upcoming bills"
        right={
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
            {soon.length === 0 ? (
              <Pressable onPress={() => setOpenAnyway(false)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Fold upcoming bills">
                <T size={14} weight="600" sub>Hide</T>
              </Pressable>
            ) : null}
            <Pressable onPress={() => router.push('/expense/recurring')} hitSlop={10} accessibilityRole="button">
              <T size={14} weight="600" style={{ color: c.accent }}>Manage</T>
            </Pressable>
          </View>
        }
      />
      <View style={[styles.card, { backgroundColor: c.card, borderColor: c.line }]}>
        <Row style={[styles.summary, { borderBottomColor: c.line }]}>
          <T size={13} sub style={{ flex: 1 }}>
            {soon.length > 0
              ? `${soon.length} due within ${SHOW_BILLS_WITHIN_DAYS} days`
              : `${scheduled.length} due in the next 30 days`}
          </T>
          <T size={13} sub>Total </T>
          <T size={14} weight="600" tabular>{fmtMoney(totalUpcoming, symbol)}</T>
        </Row>

        {shown.map((bill, i) => {
          const isUrgent = bill.dueInDays <= 3;
          const dueLabel =
            bill.dueInDays === 0
              ? 'Due today'
              : bill.dueInDays === 1
                ? 'Due tomorrow'
                : `Due in ${bill.dueInDays} days`;

          return (
            <Row
              key={bill.id}
              style={[styles.billRow, { borderBottomColor: c.line, borderBottomWidth: i === shown.length - 1 ? 0 : StyleSheet.hairlineWidth }]}
            >
              <View style={{ flex: 1 }}>
                <T size={15} weight="500" numberOfLines={1}>{bill.note}</T>
                <T size={13} numberOfLines={1} style={{ marginTop: 1, color: isUrgent ? c.danger : c.sub }}>
                  {dueLabel} · Day {bill.dueDay}{bill.method ? ` · ${bill.method}` : ''}
                </T>
              </View>
              <T size={15} weight="500" tabular>{fmtMoney(bill.amount, symbol)}</T>
              <Pressable
                onPress={() => void handlePayNow(bill)}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={`Mark ${bill.note} paid now`}
                style={({ pressed }) => [
                  styles.payButton,
                  { borderColor: c.border, backgroundColor: c.card, opacity: pressed ? 0.6 : 1 },
                ]}
              >
                <T size={14} weight="600" style={{ color: c.accent }}>Pay</T>
              </Pressable>
            </Row>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  folded: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  card: {
    borderRadius: radius.lg,
    borderWidth: 1,
    paddingHorizontal: 14,
  },
  summary: {
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  billRow: {
    gap: 12,
    minHeight: 60,
    paddingVertical: 10,
  },
  payButton: {
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
