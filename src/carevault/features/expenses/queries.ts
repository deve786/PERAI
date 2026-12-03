import { and, eq, gte, isNull, lt, sql } from 'drizzle-orm';

import type { Db } from '@cv/db/client';
import { expenses, type ExpenseCategory } from '@cv/db/schema';
import { monthBounds } from '@cv/lib/dates';

import type { ExpenseCsvRow } from './csv';
import { EXPENSE_CATEGORY_LABEL } from './labels';
import { fillMonthTotals, lastMonthKeys } from './months';

/** Sum of expenses (paise) with paid_on in [start, end) for a profile (or all profiles). */
export async function sumExpenses(
  db: Db,
  range: { start: string; end: string },
  profileId?: string | null,
): Promise<number> {
  const row = await db
    .select({ total: sql<number>`coalesce(sum(${expenses.amount}), 0)` })
    .from(expenses)
    .where(
      and(
        isNull(expenses.deletedAt),
        gte(expenses.paidOn, range.start),
        lt(expenses.paidOn, range.end),
        profileId ? eq(expenses.profileId, profileId) : undefined,
      ),
    )
    .get();
  return row?.total ?? 0;
}

export interface MonthSpend {
  thisMonth: number;
  lastMonth: number;
}

export async function monthSpend(
  db: Db,
  profileId?: string | null,
  now: Date = new Date(),
): Promise<MonthSpend> {
  const [thisMonth, lastMonth] = await Promise.all([
    sumExpenses(db, monthBounds(now), profileId),
    sumExpenses(db, monthBounds(now, -1), profileId),
  ]);
  return { thisMonth, lastMonth };
}

// ---------------------------------------------------------------- Spending screen

export interface BarItem {
  key: string;
  label: string;
  total: number;
}

/** Totals per calendar month for the last 12 months (empty months are zero). */
export async function monthlyTotals(
  db: Db,
  profileId: string | null,
  now: Date = new Date(),
): Promise<BarItem[]> {
  const keys = lastMonthKeys(now, 12);
  const start = `${keys[0].key}-01`;
  const rows = await db.all<{ m: string; total: number }>(sql`
    SELECT substr(paid_on, 1, 7) AS m, sum(amount) AS total
    FROM expenses
    WHERE deleted_at IS NULL AND paid_on >= ${start}
      ${profileId ? sql`AND profile_id = ${profileId}` : sql``}
    GROUP BY m`);
  return fillMonthTotals(keys, new Map(rows.map((r) => [r.m, r.total])));
}

export async function expenseYears(db: Db, profileId: string | null): Promise<string[]> {
  const rows = await db.all<{ y: string }>(sql`
    SELECT DISTINCT substr(paid_on, 1, 4) AS y FROM expenses
    WHERE deleted_at IS NULL ${profileId ? sql`AND profile_id = ${profileId}` : sql``}
    ORDER BY y DESC`);
  return rows.map((r) => r.y);
}

export async function totalsByCategory(
  db: Db,
  profileId: string | null,
  year: string,
): Promise<BarItem[]> {
  const rows = await db.all<{ category: ExpenseCategory; total: number }>(sql`
    SELECT category, sum(amount) AS total FROM expenses
    WHERE deleted_at IS NULL AND substr(paid_on, 1, 4) = ${year}
      ${profileId ? sql`AND profile_id = ${profileId}` : sql``}
    GROUP BY category ORDER BY total DESC`);
  return rows.map((r) => ({
    key: r.category,
    label: EXPENSE_CATEGORY_LABEL[r.category],
    total: r.total,
  }));
}

export async function totalsByHospital(
  db: Db,
  profileId: string | null,
  year: string,
): Promise<BarItem[]> {
  const rows = await db.all<{ id: string | null; name: string | null; total: number }>(sql`
    SELECT h.id AS id, h.name AS name, sum(e.amount) AS total
    FROM expenses e
    JOIN visits v ON v.id = e.visit_id
    LEFT JOIN hospitals h ON h.id = v.hospital_id
    WHERE e.deleted_at IS NULL AND substr(e.paid_on, 1, 4) = ${year}
      ${profileId ? sql`AND e.profile_id = ${profileId}` : sql``}
    GROUP BY h.id ORDER BY total DESC`);
  return rows.map((r) => ({ key: r.id ?? 'none', label: r.name ?? 'No hospital', total: r.total }));
}

/** Every expense of a year (all profiles unless one is given), oldest first, for CSV export. */
export async function expensesForYear(
  db: Db,
  profileId: string | null,
  year: string,
): Promise<ExpenseCsvRow[]> {
  return db.all<ExpenseCsvRow>(sql`
    SELECT e.paid_on AS paidOn, h.name AS hospital, d.name AS doctor, v.op_number AS opNumber,
           e.category AS category, e.amount AS amount, e.note AS note
    FROM expenses e
    JOIN visits v ON v.id = e.visit_id
    LEFT JOIN hospitals h ON h.id = v.hospital_id
    LEFT JOIN doctors d ON d.id = v.doctor_id
    WHERE e.deleted_at IS NULL AND substr(e.paid_on, 1, 4) = ${year}
      ${profileId ? sql`AND e.profile_id = ${profileId}` : sql``}
    ORDER BY e.paid_on, e.created_at`);
}
