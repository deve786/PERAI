import { format } from 'date-fns';

import {
  activeOn,
  DEFAULT_SLOT_TIMES,
  groupBody,
  groupDoses,
  groupTitle,
  planDoses,
  type PlanMedicine,
} from '../dosePlan';

const med = (over: Partial<PlanMedicine> = {}): PlanMedicine => ({
  id: 'm1',
  profileId: 'p1',
  name: 'Dolo 650',
  doseAmount: '1',
  foodTiming: 'after_food',
  slots: ['morning', 'night'],
  startDate: '2026-11-18',
  endDate: '2026-11-22',
  isSos: false,
  remindersEnabled: true,
  status: 'active',
  ...over,
});
const stamp = (d: Date) => format(d, 'yyyy-MM-dd HH:mm');

describe('planDoses', () => {
  it('1-0-1 for 5 days makes exactly 10 doses and none after day 5', () => {
    const all = planDoses([med()], DEFAULT_SLOT_TIMES, '2026-11-18', 30);
    expect(all).toHaveLength(10);
    expect(stamp(all[0].at)).toBe('2026-11-18 08:00');
    expect(stamp(all[9].at)).toBe('2026-11-22 21:00');
  });

  it('rolling 3-day windows add up to the same 10 doses', () => {
    const counts = ['2026-11-18', '2026-11-21', '2026-11-24'].map(
      (d) => planDoses([med()], DEFAULT_SLOT_TIMES, d, 3).length,
    );
    expect(counts).toEqual([6, 4, 0]);
  });

  it('is deterministic (idempotent planning)', () => {
    const a = planDoses([med()], DEFAULT_SLOT_TIMES, '2026-11-18', 3).map((d) => d.at.getTime());
    const b = planDoses([med()], DEFAULT_SLOT_TIMES, '2026-11-18', 3).map((d) => d.at.getTime());
    expect(a).toEqual(b);
  });

  it.each([
    ['paused', { status: 'paused' }],
    ['stopped', { status: 'stopped' }],
    ['completed', { status: 'completed' }],
    ['reminders off', { remindersEnabled: false }],
    ['SOS', { isSos: true }],
  ])('plans nothing for a %s medicine', (_n, over) => {
    expect(
      planDoses([med(over as Partial<PlanMedicine>)], DEFAULT_SLOT_TIMES, '2026-11-18', 3),
    ).toEqual([]);
  });

  it('keeps going for an ongoing medicine with no end date', () => {
    const m = med({ endDate: null });
    expect(planDoses([m], DEFAULT_SLOT_TIMES, '2026-12-01', 3)).toHaveLength(6);
  });

  it('respects the start date', () => {
    const m = med({ startDate: '2026-11-20' });
    expect(planDoses([m], DEFAULT_SLOT_TIMES, '2026-11-18', 3)).toHaveLength(2);
  });

  it('uses changed slot times and custom HH:mm slots', () => {
    const times = { ...DEFAULT_SLOT_TIMES, morning: '07:30' };
    const m = med({ slots: ['morning', '14:15'], endDate: '2026-11-18' });
    expect(planDoses([m], times, '2026-11-18', 1).map((d) => stamp(d.at))).toEqual([
      '2026-11-18 07:30',
      '2026-11-18 14:15',
    ]);
  });

  it('activeOn is inclusive of start and end days', () => {
    expect(activeOn(med(), '2026-11-18')).toBe(true);
    expect(activeOn(med(), '2026-11-22')).toBe(true);
    expect(activeOn(med(), '2026-11-17')).toBe(false);
    expect(activeOn(med(), '2026-11-23')).toBe(false);
  });
});

describe('groupDoses', () => {
  const pan = med({ id: 'm2', name: 'Pan 40', slots: ['morning'], doseAmount: null });

  it('groups medicines due at the same time into one notification', () => {
    const byId = new Map([med(), pan].map((m) => [m.id, m]));
    const groups = groupDoses(planDoses([med(), pan], DEFAULT_SLOT_TIMES, '2026-11-18', 1), byId);
    expect(groups).toHaveLength(2);
    expect(groups[0].items.map((i) => i.name)).toEqual(['Dolo 650', 'Pan 40']);
    expect(groupTitle(groups[0], null)).toBe('Morning medicines');
    expect(groupBody(groups[0])).toBe('Dolo 650 (1), Pan 40 — after food');
    expect(groups[0].id).toBe('dose:p1:20261118T0800');
  });

  it('omits the food note when timings differ', () => {
    const other = med({ id: 'm3', name: 'X', foodTiming: 'before_food', slots: ['morning'] });
    const byId = new Map([med(), other].map((m) => [m.id, m]));
    const g = groupDoses(planDoses([med(), other], DEFAULT_SLOT_TIMES, '2026-11-18', 1), byId)[0];
    expect(groupBody(g)).not.toContain('food');
  });

  it('adds the profile name for multi-profile titles', () => {
    const byId = new Map([[med().id, med()]]);
    const g = groupDoses(planDoses([med()], DEFAULT_SLOT_TIMES, '2026-11-18', 1), byId)[0];
    expect(groupTitle(g, 'Amma')).toBe('Morning medicines · Amma');
  });
});
