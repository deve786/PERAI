import { addDays, format, parseISO } from 'date-fns';

import type { DoseSlot, FoodTiming } from '@cv/db/schema';

export type SlotTimes = Record<DoseSlot, string>;

export const DEFAULT_SLOT_TIMES: SlotTimes = {
  morning: '08:00',
  afternoon: '13:00',
  evening: '18:00',
  night: '21:00',
};

export const SLOT_LABEL: Record<DoseSlot, string> = {
  morning: 'Morning',
  afternoon: 'Afternoon',
  evening: 'Evening',
  night: 'Night',
};

export const SLOT_ORDER: DoseSlot[] = ['morning', 'afternoon', 'evening', 'night'];

export interface PlanMedicine {
  id: string;
  profileId: string;
  name: string;
  doseAmount: string | null;
  foodTiming: FoodTiming;
  /** Slot names or custom "HH:mm" times. */
  slots: string[];
  /** yyyy-MM-dd (inclusive) */
  startDate: string | null;
  /** yyyy-MM-dd (inclusive); null = ongoing */
  endDate: string | null;
  isSos: boolean;
  remindersEnabled: boolean;
  status: string;
}

export interface PlannedDose {
  medicineId: string;
  profileId: string;
  /** Slot name, or the custom "HH:mm" */
  slot: string;
  /** Local date-time of the dose */
  at: Date;
}

const HHMM = /^\d{1,2}:\d{2}$/;

export function slotClock(slot: string, times: SlotTimes): string | null {
  if (HHMM.test(slot)) return slot.padStart(5, '0');
  return (times as Record<string, string>)[slot] ?? null;
}

export function atLocal(dateIso: string, hhmm: string): Date {
  const [y, m, d] = dateIso.split('-').map(Number);
  const [h, mi] = hhmm.split(':').map(Number);
  return new Date(y, m - 1, d, h, mi, 0, 0);
}

export const isoDay = (d: Date): string => format(d, 'yyyy-MM-dd');

/** Does this medicine need a dose on this day? */
export function activeOn(m: PlanMedicine, dayIso: string): boolean {
  if (m.status !== 'active' || m.isSos || !m.remindersEnabled) return false;
  if (m.startDate && dayIso < m.startDate) return false;
  if (m.endDate && dayIso > m.endDate) return false;
  return true;
}

/** All doses for `days` days from `fromDayIso` (inclusive). Passed times of today are included. */
export function planDoses(
  medicines: PlanMedicine[],
  times: SlotTimes,
  fromDayIso: string,
  days: number,
): PlannedDose[] {
  const out: PlannedDose[] = [];
  for (let i = 0; i < days; i++) {
    const day = isoDay(addDays(parseISO(fromDayIso), i));
    for (const m of medicines) {
      if (!activeOn(m, day)) continue;
      for (const slot of m.slots) {
        const clock = slotClock(slot, times);
        if (!clock) continue;
        out.push({ medicineId: m.id, profileId: m.profileId, slot, at: atLocal(day, clock) });
      }
    }
  }
  return out.sort((a, b) => a.at.getTime() - b.at.getTime());
}

export interface DoseGroup {
  /** Deterministic id: profile + local time, so re-planning is idempotent. */
  id: string;
  at: Date;
  profileId: string;
  slot: string;
  items: { medicineId: string; name: string; doseAmount: string | null; foodTiming: FoodTiming }[];
}

/** One notification per profile and time, listing every medicine due then. */
export function groupDoses(planned: PlannedDose[], byId: Map<string, PlanMedicine>): DoseGroup[] {
  const groups = new Map<string, DoseGroup>();
  for (const d of planned) {
    const m = byId.get(d.medicineId);
    if (!m) continue;
    const id = `dose:${d.profileId}:${format(d.at, "yyyyMMdd'T'HHmm")}`;
    const g = groups.get(id) ?? { id, at: d.at, profileId: d.profileId, slot: d.slot, items: [] };
    g.items.push({
      medicineId: m.id,
      name: m.name,
      doseAmount: m.doseAmount,
      foodTiming: m.foodTiming,
    });
    groups.set(id, g);
  }
  return [...groups.values()].sort((a, b) => a.at.getTime() - b.at.getTime());
}

const FOOD_TEXT: Record<FoodTiming, string> = {
  before_food: 'before food',
  after_food: 'after food',
  with_food: 'with food',
  empty_stomach: 'on an empty stomach',
  any: '',
};

export function foodText(t: FoodTiming): string {
  return FOOD_TEXT[t];
}

/** "Morning medicines" / "Medicines". */
export function groupTitle(g: DoseGroup, profileName: string | null): string {
  const base = (SLOT_ORDER as string[]).includes(g.slot)
    ? `${SLOT_LABEL[g.slot as DoseSlot]} medicines`
    : 'Medicines';
  return profileName ? `${base} · ${profileName}` : base;
}

/** "Dolo 650, Pan 40 — after food" (food shown when all share the same timing). */
export function groupBody(g: DoseGroup): string {
  const names = g.items
    .map((i) => (i.doseAmount ? `${i.name} (${i.doseAmount})` : i.name))
    .join(', ');
  const foods = new Set(g.items.map((i) => i.foodTiming));
  const only = foods.size === 1 ? [...foods][0] : 'any';
  return only !== 'any' ? `${names} — ${FOOD_TEXT[only]}` : names;
}
