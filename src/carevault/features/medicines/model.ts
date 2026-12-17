import type { PrescriptionMedicine } from '@shared/schemas';

import type { DoseSlot, FoodTiming, Medicine, MedicineForm } from '@cv/db/schema';
import { newId } from '@cv/lib/ids';

import { findMedicine } from '@cv/db/seeds/medicineCatalog';
import {
  normalizeForm,
  parseDuration,
  parseFoodTiming,
  parseFrequency,
  splitFormPrefix,
} from './shorthand';

/** Editable form state for one medicine (review screen and manual add/edit). */
export interface MedicineDraft {
  key: string;
  /** Existing row id when editing. */
  id: string | null;
  name: string;
  genericName: string;
  strength: string;
  form: MedicineForm;
  doseAmount: string;
  frequencyPattern: string;
  /** Slot names or custom "HH:mm" */
  slots: string[];
  foodTiming: FoodTiming;
  durationDays: number | null;
  isSos: boolean;
  isOngoing: boolean;
  instructions: string;
  stockCount: number | null;
  remindersEnabled: boolean;
  /** 0–1 from the AI; null for manual entries. */
  confidence: number | null;
  /** A short note shown on the card, e.g. what the medicine is usually for. Not saved. */
  hint?: string | null;
  /** True when it came from a suggestion rather than from the paper. */
  suggested?: boolean;
}

export function emptyDraft(): MedicineDraft {
  return {
    key: newId(),
    id: null,
    name: '',
    genericName: '',
    strength: '',
    form: 'tablet',
    doseAmount: '1',
    frequencyPattern: '',
    slots: ['morning'],
    foodTiming: 'any',
    durationDays: null,
    isSos: false,
    isOngoing: false,
    instructions: '',
    stockCount: null,
    remindersEnabled: true,
    confidence: null,
  };
}

/** Pattern like "1-0-1" for the chosen slots (morning/afternoon/night; evening needs 4 parts). */
export function patternForSlots(slots: string[]): string {
  const named = slots.filter((s) => ['morning', 'afternoon', 'evening', 'night'].includes(s));
  if (named.length === 0) return '';
  if (named.includes('evening')) {
    return (['morning', 'afternoon', 'evening', 'night'] as const)
      .map((s) => (named.includes(s) ? '1' : '0'))
      .join('-');
  }
  return (['morning', 'afternoon', 'night'] as const)
    .map((s) => (named.includes(s) ? '1' : '0'))
    .join('-');
}

/** Turns what the AI read into a draft, using the shorthand rules for anything it left out. */
export function draftFromPrescription(m: PrescriptionMedicine): MedicineDraft {
  const prefix = splitFormPrefix(m.name);
  const name = prefix.name;
  const freqText = [m.frequency_pattern, m.instructions].filter(Boolean).join(' ');
  const freq = parseFrequency(freqText);
  const aiSlots: string[] = m.slots ?? [];
  const slots = aiSlots.length ? aiSlots : freq.slots;
  const isSos = m.is_sos || freq.isSos;
  const catalog = findMedicine(name);
  const duration =
    m.duration_days ??
    parseDuration([m.instructions, m.frequency_pattern].filter(Boolean).join(' '));

  return {
    ...emptyDraft(),
    name,
    genericName: catalog?.generic ?? '',
    strength: m.strength ?? catalog?.strength ?? '',
    form: m.form ?? prefix.form ?? catalog?.form ?? normalizeForm(null),
    doseAmount:
      m.dose_amount ??
      (freq.amounts[0] ? String(freq.amounts[0] === 0.5 ? '½' : freq.amounts[0]) : '1'),
    frequencyPattern: m.frequency_pattern ?? freq.pattern ?? patternForSlots(slots),
    slots: isSos ? [] : slots,
    foodTiming: m.food_timing ?? parseFoodTiming(freqText),
    durationDays: duration,
    isSos,
    instructions: m.instructions ?? '',
    confidence: m.confidence,
  };
}

export function draftFromRow(r: Medicine): MedicineDraft {
  let slots: string[] = [];
  try {
    slots = JSON.parse(r.slots) as string[];
  } catch {
    slots = [];
  }
  return {
    key: r.id,
    id: r.id,
    name: r.name,
    genericName: r.genericName ?? '',
    strength: r.strength ?? '',
    form: r.form,
    doseAmount: r.doseAmount ?? '',
    frequencyPattern: r.frequencyPattern ?? '',
    slots,
    foodTiming: r.foodTiming,
    durationDays: r.durationDays,
    isSos: r.isSos,
    isOngoing: r.isOngoing,
    instructions: r.instructions ?? '',
    stockCount: r.stockCount,
    remindersEnabled: r.remindersEnabled,
    confidence: null,
  };
}

export interface DraftCheck {
  errors: string[];
  warnings: string[];
}

/** Blocking problems and soft warnings for one draft. */
export function checkDraft(d: MedicineDraft): DraftCheck {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!d.name.trim()) errors.push('Enter the medicine name.');
  if (!d.isSos && d.slots.length === 0)
    errors.push('Choose when to take it, or mark it "as needed".');
  if (d.name.trim() && !findMedicine(d.name))
    warnings.push('Check spelling: not in our medicine list.');
  if (d.confidence !== null && d.confidence < 0.6)
    warnings.push('The app was not sure about this one. Please check it.');
  return { errors, warnings };
}

export const toggleSlot = (slots: string[], slot: DoseSlot): string[] =>
  slots.includes(slot) ? slots.filter((s) => s !== slot) : [...slots, slot];
