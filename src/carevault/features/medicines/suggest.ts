import { MEDICINE_CATALOG } from '@cv/db/seeds/medicineCatalog';

import { emptyDraft, type MedicineDraft } from './model';

/** The strength and form most brands of this generic come in (the commonest one in the list). */
export function typicalFor(
  generic: string,
): { strength: string; form: MedicineDraft['form'] } | null {
  const want = generic.trim().toLowerCase();
  const matches = MEDICINE_CATALOG.filter((m) => m.generic.toLowerCase() === want && m.strength);
  if (matches.length === 0) return null;
  const count = new Map<string, number>();
  for (const m of matches) count.set(m.strength, (count.get(m.strength) ?? 0) + 1);
  const strength = [...count.entries()].sort((a, b) => b[1] - a[1])[0][0];
  const form = matches.find((m) => m.strength === strength)?.form ?? 'tablet';
  return { strength, form };
}

/** The schedule the paper gives to its own medicine; a suggestion is offered on the same course. */
export function scheduleFromPaper(drafts: MedicineDraft[]): MedicineDraft | null {
  return drafts.find((d) => !d.suggested && !d.isSos && d.slots.length > 0) ?? null;
}

/**
 * A draft for a suggested medicine: the usual strength from the medicine list, and the same
 * times, days and food timing as the paper's own medicine. Everything is marked to be checked.
 */
export function draftForSuggestion(
  s: { name: string; why?: string },
  paper: MedicineDraft | null,
): MedicineDraft {
  const name = s.name.charAt(0).toUpperCase() + s.name.slice(1);
  const typical = typicalFor(s.name);
  const base: MedicineDraft = {
    ...emptyDraft(),
    name,
    genericName: name,
    strength: typical?.strength ?? '',
    form: typical?.form ?? 'tablet',
    confidence: 0.3,
    suggested: true,
  };
  if (!paper) {
    return {
      ...base,
      slots: [],
      hint: 'Suggested, not written on your paper. Choose the times, and ask your doctor or pharmacist for the dose.',
    };
  }
  return {
    ...base,
    doseAmount: paper.doseAmount || '1',
    frequencyPattern: paper.frequencyPattern,
    slots: paper.slots,
    durationDays: paper.durationDays,
    foodTiming: paper.foodTiming,
    hint: `Suggested, not written on your paper. Times and days copied from ${paper.name}; the strength is the usual one. Check the dose with your doctor or pharmacist.`,
  };
}
