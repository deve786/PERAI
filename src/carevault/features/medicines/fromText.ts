import type { PrescriptionMedicine } from '@shared/schemas';

import { draftFromPrescription, type MedicineDraft } from './model';
import { parseDuration, parseFoodTiming, parseFrequency, splitFormPrefix } from './shorthand';

/** Where the dose / duration part of a line starts: the name is everything before it. */
const TAIL_START =
  /(?:\d+(?:\.\d+)?|½|¼|¾)\s*[-–]\s*(?:\d+(?:\.\d+)?|½|¼|¾)\s*[-–]\s*(?:\d+(?:\.\d+)?|½|¼|¾)|\b(?:OD|BD|BID|TDS|TID|QID|QDS|HS|SOS|PRN)\b|\bx\s*\d|[×]\s*\d|\bfor\s+\d|\b\d+\s*(?:days?|d|weeks?|wks?|months?)\b|\b(?:before|after|with)\s+(?:food|meals?)\b/i;

/** Lines that are headings or details of the patient, never a medicine. */
const NOT_A_MEDICINE =
  /^(?:date|name|age|sex|op|opd|uhid|mrd|reg|dept|department|doctor|dr|fee|amount|c\/o|diagnosis|adv|advice|follow|review|bp|pulse|temp|wt|weight|ht|spo2)\b/i;

const STRENGTH = /(\d+(?:\.\d+)?\s*(?:mg|mcg|µg|g|ml|iu|%))/i;
const NUMBERING = /^\s*(?:\d{1,2}\s*[.)]|[-•*])\s+/;
const RX_MARK = /^\s*(?:Rx|℞|Rp)\s*[.:]?\s*/i;
const FORM_T = /^\s*(T|C)\s*[.\-]\s*(?=[A-Za-z])/;

/**
 * Pure: finds medicines written one per line, such as "Tab. Name 500 mg 1-0-1 x 5 days".
 * A line counts only if it carries a "Tab/Cap/Syp/Inj" word or a dose pattern, so ordinary
 * lines of the ticket are never turned into medicines. Doses like 1-1-1 inside a date are ignored.
 */
export function findMedicinesInText(text: string): MedicineDraft[] {
  const out: MedicineDraft[] = [];
  const seen = new Set<string>();

  for (const raw of text.replace(/\r/g, '').split('\n')) {
    let line = raw.replace(/\s+/g, ' ').trim();
    if (line.length < 4) continue;
    line = line.replace(NUMBERING, '').replace(RX_MARK, '').trim();
    if (NOT_A_MEDICINE.test(line)) continue;

    // "T. Name" / "C. Name" is the handwritten short form of Tab / Cap.
    const short = FORM_T.exec(line);
    if (short)
      line = `${short[1].toUpperCase() === 'T' ? 'Tab' : 'Cap'}. ${line.slice(short[0].length)}`;

    const prefix = splitFormPrefix(line);
    const freq = parseFrequency(line);
    const freqOk = (freq.pattern !== null || freq.isSos) && freq.amounts.every((a) => a <= 4);
    if (!prefix.form && !freqOk) continue;

    const tail = TAIL_START.exec(prefix.name);
    const namePart = (tail ? prefix.name.slice(0, tail.index) : prefix.name).trim();
    const rest = tail ? prefix.name.slice(tail.index) : '';
    // A form word alone ("Tab") with nothing readable after it is not a medicine.
    const strengthMatch = STRENGTH.exec(namePart);
    const name = namePart
      .replace(STRENGTH, '')
      .replace(/[^A-Za-z0-9 .'&-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!/[A-Za-z]{3}/.test(name) || name.length > 40) continue;
    const shown = name.charAt(0).toUpperCase() + name.slice(1);

    const key = shown.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    const med: PrescriptionMedicine = {
      name: prefix.form ? `${prefix.form === 'tablet' ? 'Tab' : prefix.form} ${shown}` : shown,
      strength: strengthMatch ? strengthMatch[1].replace(/\s+/g, ' ') : null,
      form: prefix.form,
      dose_amount: null,
      frequency_pattern: freq.pattern,
      slots: freq.slots,
      food_timing: parseFoodTiming(rest),
      duration_days: parseDuration(rest),
      is_sos: freq.isSos,
      instructions: rest.trim() || null,
      confidence: 0.55,
    };
    const draft = draftFromPrescription(med);
    // draftFromPrescription splits the prefix back off; keep the clean name.
    out.push({ ...draft, name: shown });
  }
  return out;
}
