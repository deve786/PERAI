import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { and, eq, gte, isNull } from 'drizzle-orm';
import { Platform } from 'react-native';

import type { Db } from '@cv/db/client';
import { doseLogs, medicines, profiles, type Medicine } from '@cv/db/schema';
import { nowIso, newId } from '@cv/lib/ids';
import { todayIso } from '@cv/lib/dates';

import { canScheduleNotifications } from '../reminders/notifications';
import { getSetting } from '../settings/queries';
import {
  groupBody,
  groupDoses,
  groupTitle,
  planDoses,
  isoDay,
  type PlanMedicine,
} from './dosePlan';
import { completeExpiredMedicines, getSlotTimes, markMissedDoses, markSlotDoses } from './queries';
import { daysOfStockLeft, refillDue, unitsPerDay } from './stock';

export const DOSE_CHANNEL = 'doses';
export const DOSE_CATEGORY = 'dose';
/** Schedule only this many days ahead and top up on every app open / medicine change. */
export const WINDOW_DAYS = 3;
export const SNOOZE_MINUTES = 15;

export type DoseAction = 'taken' | 'skip' | 'snooze';

export async function configureDoseNotifications(): Promise<void> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(DOSE_CHANNEL, {
      name: 'Medicine reminders',
      importance: AndroidImportance.HIGH,
      lightColor: '#0F9D8A',
      enableVibrate: true,
    });
  }
  await Notifications.setNotificationCategoryAsync(DOSE_CATEGORY, [
    { identifier: 'taken', buttonTitle: 'Taken', options: { opensAppToForeground: false } },
    {
      identifier: 'snooze',
      buttonTitle: `Snooze ${SNOOZE_MINUTES} min`,
      options: { opensAppToForeground: false },
    },
    { identifier: 'skip', buttonTitle: 'Skip', options: { opensAppToForeground: false } },
  ]);
}

export function toPlanMedicine(m: Medicine): PlanMedicine {
  let slots: string[] = [];
  try {
    slots = JSON.parse(m.slots) as string[];
  } catch {
    slots = [];
  }
  return {
    id: m.id,
    profileId: m.profileId,
    name: m.name,
    doseAmount: m.doseAmount,
    foodTiming: m.foodTiming,
    slots,
    startDate: m.startDate,
    endDate: m.endDate,
    isSos: m.isSos,
    remindersEnabled: m.remindersEnabled,
    status: m.status,
  };
}

/**
 * Idempotent: makes dose_logs and scheduled notifications match the active medicines for the next
 * WINDOW_DAYS days. Safe to call on every app open and after any medicine change.
 *  - expired courses are completed and their reminders cancelled;
 *  - one notification per profile + time lists every medicine due then;
 *  - doses nobody acted on within `missed_dose_after_minutes` become "missed".
 */
export async function rescheduleDoseNotifications(db: Db, now: Date = new Date()): Promise<void> {
  const today = isoDay(now);
  await completeExpiredMedicines(db, today);

  const rows = await db
    .select()
    .from(medicines)
    .where(and(eq(medicines.status, 'active'), isNull(medicines.deletedAt)));
  const plan = rows.map(toPlanMedicine);
  const byId = new Map(plan.map((m) => [m.id, m]));
  const times = await getSlotTimes(db);
  const planned = planDoses(plan, times, today, WINDOW_DAYS);

  // 1. dose_logs for the whole window (including slots already passed today)
  const stamp = nowIso();
  for (const d of planned) {
    await db
      .insert(doseLogs)
      .values({
        id: newId(),
        createdAt: stamp,
        updatedAt: stamp,
        medicineId: d.medicineId,
        profileId: d.profileId,
        scheduledAt: d.at.toISOString(),
        slot: d.slot,
        status: 'pending',
      })
      .onConflictDoNothing();
  }

  // 2. missed doses
  const grace = Number(await getSetting(db, 'missed_dose_after_minutes')) || 60;
  await markMissedDoses(db, now.getTime(), grace);

  // 3. notifications
  if (!(await canScheduleNotifications())) return;
  await configureDoseNotifications();
  const profileRows = await db.select().from(profiles).where(isNull(profiles.deletedAt));
  const multi = profileRows.length > 1;
  const names = new Map(profileRows.map((p) => [p.id, p.name]));

  const groups = groupDoses(planned, byId).filter((g) => g.at.getTime() > now.getTime());
  const wanted = new Map(groups.map((g) => [g.id, g]));

  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const existing = scheduled.filter((n) => n.content.data?.kind === 'dose');
  for (const n of existing) {
    const isSnooze = n.content.data?.snooze === true;
    if (!isSnooze && !wanted.has(n.identifier)) {
      await Notifications.cancelScheduledNotificationAsync(n.identifier).catch(() => undefined);
    }
  }
  const have = new Set(existing.map((n) => n.identifier));
  for (const g of groups) {
    if (have.has(g.id)) continue;
    await Notifications.scheduleNotificationAsync({
      identifier: g.id,
      content: {
        title: groupTitle(g, multi ? (names.get(g.profileId) ?? null) : null),
        body: groupBody(g),
        categoryIdentifier: DOSE_CATEGORY,
        data: { kind: 'dose', profileId: g.profileId, at: g.at.toISOString() },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: g.at,
        channelId: DOSE_CHANNEL,
      },
    });
  }
}

/** Cancels every scheduled dose notification (e.g. before a restore). */
export async function cancelAllDoseNotifications(): Promise<void> {
  const all = await Notifications.getAllScheduledNotificationsAsync();
  for (const n of all) {
    if (n.content.data?.kind === 'dose') {
      await Notifications.cancelScheduledNotificationAsync(n.identifier).catch(() => undefined);
    }
  }
}

/** Fires a local notice when a Taken dose pushes the stock under the alert threshold. */
export async function maybeNotifyRefill(
  m: Medicine,
  before: number | null,
  after: number | null,
): Promise<void> {
  if (after === null || before === after || !(await canScheduleNotifications())) return;
  const perDay = unitsPerDay(m.timesPerDay, m.doseAmount);
  const remaining = m.endDate ? Math.max(0, daysBetween(todayIso(), m.endDate) + 1) : null;
  const was = refillDue(before, perDay, m.refillAlertDays, remaining);
  const now = refillDue(after, perDay, m.refillAlertDays, remaining);
  if (now && !was) {
    const left = daysOfStockLeft(after, perDay) ?? 0;
    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Time to refill',
        body: `${m.name} will run out in ${left} day${left === 1 ? '' : 's'}.`,
        data: { kind: 'refill', medicineId: m.id },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: 2,
        channelId: DOSE_CHANNEL,
      },
    });
  }
}

function daysBetween(aIso: string, bIso: string): number {
  return Math.round(
    (new Date(`${bIso}T00:00:00`).getTime() - new Date(`${aIso}T00:00:00`).getTime()) / 86_400_000,
  );
}

/** Handles Taken / Skip / Snooze pressed on a dose notification. Idempotent. */
export async function handleDoseAction(
  db: Db,
  action: DoseAction,
  data: { profileId?: unknown; at?: unknown },
): Promise<void> {
  if (typeof data.profileId !== 'string' || typeof data.at !== 'string') return;
  if (action === 'snooze') {
    await markSlotDoses(db, data.profileId, data.at, 'snoozed');
    const open = await db
      .select()
      .from(doseLogs)
      .where(
        and(
          eq(doseLogs.profileId, data.profileId),
          eq(doseLogs.scheduledAt, data.at),
          eq(doseLogs.status, 'snoozed'),
        ),
      );
    if (open.length === 0) return;
    const names = (
      await Promise.all(
        open.map((l) => db.select().from(medicines).where(eq(medicines.id, l.medicineId)).get()),
      )
    )
      .filter((m): m is Medicine => !!m)
      .map((m) => m.name);
    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Medicines (snoozed)',
        body: names.join(', '),
        categoryIdentifier: DOSE_CATEGORY,
        data: { kind: 'dose', snooze: true, profileId: data.profileId, at: data.at },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: SNOOZE_MINUTES * 60,
        channelId: DOSE_CHANNEL,
      },
    });
    return;
  }
  const done = await markSlotDoses(
    db,
    data.profileId,
    data.at,
    action === 'taken' ? 'taken' : 'skipped',
  );
  for (const r of done) await maybeNotifyRefill(r.medicine, r.before, r.after);
}

/** Used by tests / screens that need "doses from today on". */
export async function futureOpenDoseCount(db: Db, fromIso: string): Promise<number> {
  const rows = await db
    .select()
    .from(doseLogs)
    .where(and(gte(doseLogs.scheduledAt, fromIso), eq(doseLogs.status, 'pending')));
  return rows.length;
}
