import { and, eq, gte, isNull } from 'drizzle-orm';

import type { Db } from '@cv/db/client';
import { doctors, hospitals, visits } from '@cv/db/schema';
import { todayIso } from '@cv/lib/dates';

import { getSetting } from '../settings/queries';
import {
  canScheduleNotifications,
  cancelScheduled,
  scheduledIds,
  scheduleLocal,
} from './notifications';
import { needsReschedule, parseNotificationIds, planReminders, reminderBody } from './plan';

/**
 * Makes the scheduled notifications match a visit's current follow-up date: cancels the old
 * ones, schedules the new pair (day before at the reminder time + 7 AM on the day) and stores
 * their ids on the visit. Deleted visits and cleared dates leave no reminders behind.
 */
export async function syncVisitReminders(db: Db, visitId: string): Promise<void> {
  const row = await db
    .select({
      visit: visits,
      hospitalName: hospitals.name,
      doctorName: doctors.name,
    })
    .from(visits)
    .leftJoin(hospitals, eq(hospitals.id, visits.hospitalId))
    .leftJoin(doctors, eq(doctors.id, visits.doctorId))
    .where(eq(visits.id, visitId))
    .get();
  if (!row) return;
  const { visit } = row;

  await cancelScheduled(parseNotificationIds(visit.followUpNotificationIds));

  let ids: string[] = [];
  if (!visit.deletedAt && visit.followUpDate && (await canScheduleNotifications())) {
    const reminderTime = await getSetting(db, 'follow_up_reminder_time');
    for (const item of planReminders(visit.followUpDate, reminderTime)) {
      ids.push(
        await scheduleLocal(
          item.at,
          'Follow-up visit',
          reminderBody(item.kind, {
            doctorName: row.doctorName,
            hospitalName: row.hospitalName,
            opNumber: visit.opNumber,
          }),
          { visitId },
        ),
      );
    }
  }

  const json = ids.length ? JSON.stringify(ids) : null;
  if (json !== visit.followUpNotificationIds) {
    await db.update(visits).set({ followUpNotificationIds: json }).where(eq(visits.id, visitId));
  }
  ids = [];
}

/** Re-plans every upcoming follow-up (used when the reminder time setting changes). */
export async function rescheduleAllReminders(db: Db): Promise<void> {
  const rows = await db
    .select({ id: visits.id })
    .from(visits)
    .where(and(isNull(visits.deletedAt), gte(visits.followUpDate, todayIso())));
  for (const r of rows) await syncVisitReminders(db, r.id);
}

/**
 * On app start: any future follow-up whose notifications are missing (reinstall, restored
 * backup, cleared data) is scheduled again. Safe to run repeatedly.
 */
export async function reconcileReminders(db: Db): Promise<number> {
  if (!(await canScheduleNotifications())) return 0;
  const [scheduled, reminderTime, rows] = await Promise.all([
    scheduledIds(),
    getSetting(db, 'follow_up_reminder_time'),
    db
      .select()
      .from(visits)
      .where(and(isNull(visits.deletedAt), gte(visits.followUpDate, todayIso()))),
  ]);

  let fixed = 0;
  for (const v of rows) {
    if (!v.followUpDate) continue;
    const expected = planReminders(v.followUpDate, reminderTime).length;
    if (needsReschedule(parseNotificationIds(v.followUpNotificationIds), scheduled, expected)) {
      await syncVisitReminders(db, v.id);
      fixed++;
    }
  }
  return fixed;
}
