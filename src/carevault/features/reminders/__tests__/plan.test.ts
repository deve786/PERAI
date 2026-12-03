import {
  needsReschedule,
  parseNotificationIds,
  parseReminderTime,
  planReminders,
  reminderBody,
} from '../plan';

const NOW = new Date(2026, 10, 17, 10, 0, 0); // 17 Nov 2026, 10:00

describe('planReminders', () => {
  it('schedules the evening before at the reminder time and 7 AM on the day', () => {
    const plan = planReminders('2026-11-25', '19:00', NOW);
    expect(plan.map((p) => p.kind)).toEqual(['eve', 'day']);
    expect(plan[0].at).toEqual(new Date(2026, 10, 24, 19, 0, 0));
    expect(plan[1].at).toEqual(new Date(2026, 10, 25, 7, 0, 0));
  });
  it('honours a custom reminder time', () => {
    expect(planReminders('2026-11-25', '20:30', NOW)[0].at).toEqual(
      new Date(2026, 10, 24, 20, 30, 0),
    );
  });
  it('crosses month boundaries for the evening-before reminder', () => {
    expect(planReminders('2026-12-01', '19:00', NOW)[0].at).toEqual(
      new Date(2026, 10, 30, 19, 0, 0),
    );
  });
  it('drops reminders whose time has already passed', () => {
    // follow-up tomorrow (18 Nov): evening-before was 17 Nov 19:00 (still future), day-of is future
    expect(planReminders('2026-11-18', '19:00', NOW).map((p) => p.kind)).toEqual(['eve', 'day']);
    // later today at 20:00: evening reminder (yesterday) is gone, only the day-of one is left
    expect(
      planReminders('2026-11-17', '19:00', new Date(2026, 10, 17, 6, 0, 0)).map((p) => p.kind),
    ).toEqual(['day']);
    expect(planReminders('2026-11-17', '19:00', NOW)).toEqual([]);
    expect(planReminders('2026-10-01', '19:00', NOW)).toEqual([]);
  });
  it('ignores malformed dates', () => {
    expect(planReminders('', '19:00', NOW)).toEqual([]);
    expect(planReminders('soon', '19:00', NOW)).toEqual([]);
  });
});

describe('parseReminderTime', () => {
  it('parses HH:mm and falls back to 19:00 for bad values', () => {
    expect(parseReminderTime('07:05')).toEqual({ hour: 7, minute: 5 });
    expect(parseReminderTime('25:00')).toEqual({ hour: 19, minute: 0 });
    expect(parseReminderTime('nonsense')).toEqual({ hour: 19, minute: 0 });
  });
});

describe('reminderBody', () => {
  it('matches the requested wording', () => {
    expect(
      reminderBody('eve', {
        doctorName: 'Anitha Menon',
        hospitalName: 'Taluk Hospital',
        opNumber: '48213',
      }),
    ).toBe('Follow-up tomorrow: Dr. Anitha Menon at Taluk Hospital. OP No: 48213');
  });
  it('does not double the Dr. prefix', () => {
    expect(reminderBody('day', { doctorName: 'Dr. Rajesh Nair', hospitalName: 'KIMS' })).toBe(
      'Follow-up today: Dr. Rajesh Nair at KIMS.',
    );
  });
  it('skips parts that are missing', () => {
    expect(reminderBody('eve', { hospitalName: 'Clinic', opNumber: '12' })).toBe(
      'Follow-up tomorrow: Clinic. OP No: 12',
    );
    expect(reminderBody('eve', {})).toBe('Follow-up tomorrow.');
  });
});

describe('notification id bookkeeping', () => {
  it('parses stored ids defensively', () => {
    expect(parseNotificationIds('["a","b"]')).toEqual(['a', 'b']);
    expect(parseNotificationIds(null)).toEqual([]);
    expect(parseNotificationIds('{oops')).toEqual([]);
    expect(parseNotificationIds('[1,"x"]')).toEqual(['x']);
  });
  it('flags follow-ups whose notifications went missing', () => {
    const scheduled = new Set(['a', 'b']);
    expect(needsReschedule(['a', 'b'], scheduled, 2)).toBe(false);
    expect(needsReschedule(['a', 'gone'], scheduled, 2)).toBe(true);
    expect(needsReschedule([], scheduled, 2)).toBe(true); // restored data, nothing stored
    expect(needsReschedule(['a'], scheduled, 2)).toBe(true); // one fired, expected both
  });
  it('flags stale ids when no reminder should exist any more', () => {
    expect(needsReschedule(['a'], new Set(['a']), 0)).toBe(true);
    expect(needsReschedule([], new Set(), 0)).toBe(false);
    expect(needsReschedule(['x'], new Set(), 0)).toBe(false);
  });
});
