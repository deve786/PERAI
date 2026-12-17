import { useEffect, useRef, useState } from 'react';
import { useWatch, type UseFormReturn } from 'react-hook-form';

import { useDbQuery } from '@cv/db/useDbQuery';
import { newId } from '@cv/lib/ids';
import { todayIso } from '@cv/lib/dates';
import { useScanStore } from '@cv/store/scan';
import { toast } from '@cv/store/toast';

import { listDoctors } from '../doctors/queries';
import { listHospitals } from '../hospitals/queries';
import { defaultDocType, type VisitFormValues } from '../visits/schema';
import type { DetectedFields } from '../visits/types';
import { aiTicketAvailable, readTicketWithAi, type Suggestion } from './aiTicket';
import { extractOpTicketFields, type ExtractedFields } from './extractOpTicketFields';
import { recognizeText } from './recognize';

export interface ScanIntake {
  detected: DetectedFields;
  /** Hospital name read from the ticket that matched no saved hospital. */
  hospitalSuggestion: string | null;
  dismissSuggestion: () => void;
  /** Doctor name read from the ticket that matched no saved doctor. */
  doctorSuggestion: string | null;
  dismissDoctorSuggestion: () => void;
  /** Set when the on-device read found little (handwriting): offers the optional AI read. */
  aiOffer: { busy: boolean; run: () => void; dismiss: () => void } | null;
  /** Ideas for the complaint that were not on the paper (after an AI read). */
  aiSuggestions: Suggestion[];
}

/**
 * Connects scanning to the visit form:
 *  1. images returned by the scanner screen become document drafts;
 *  2. every new image draft is OCR'd on-device (in the background), text stored on the draft;
 *  3. OP-ticket text is mined for fields that are filled ONLY when the form field is still empty.
 */
export function useScanIntake(form: UseFormReturn<VisitFormValues>): ScanIntake {
  const docs = useWatch({ control: form.control, name: 'docs' });
  const scanned = useScanStore((s) => s.results);
  const hospitals = useDbQuery((db) => listHospitals(db), []);
  const doctors = useDbQuery((db) => listDoctors(db), []);
  const hospitalsRef = useRef(hospitals.data ?? []);
  const doctorsRef = useRef(doctors.data ?? []);
  const attempted = useRef(new Set<string>());
  const extracted = useRef(new Set<string>());
  const [detected, setDetected] = useState<DetectedFields>({});
  const [suggestion, setSuggestion] = useState<string | null>(null);
  const [doctorSuggestion, setDoctorSuggestion] = useState<string | null>(null);

  /** Returns how many form fields were filled in. */
  const [aiDoc, setAiDoc] = useState<string | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiSuggestions, setAiSuggestions] = useState<Suggestion[]>([]);

  const applyExtraction = (text: string): number =>
    applyFound(extractOpTicketFields(text, hospitalsRef.current, doctorsRef.current));

  const applyFound = (found: ExtractedFields): number => {
    const values = form.getValues();
    const flags: DetectedFields = {};

    if (found.opNumber && !values.opNumber.trim()) {
      form.setValue('opNumber', found.opNumber, { shouldDirty: true });
      flags.opNumber = true;
    }
    // The date starts as "today"; only replace it if the user has not chosen one.
    const dateTouched = form.getFieldState('visitDate', form.formState).isDirty;
    if (found.date && !dateTouched && found.date <= todayIso()) {
      form.setValue('visitDate', found.date, { shouldDirty: true });
      flags.visitDate = true;
    }
    if (found.hospitalId && !values.hospitalId) {
      form.setValue('hospitalId', found.hospitalId, { shouldDirty: true });
      flags.hospitalId = true;
    } else if (found.hospitalName && !values.hospitalId) {
      setSuggestion(found.hospitalName);
    }
    if (found.doctorId && !values.doctorId) {
      form.setValue('doctorId', found.doctorId, { shouldDirty: true });
      flags.doctorId = true;
      // A saved doctor also tells us the hospital when none was detected.
      const doc = doctorsRef.current.find((d) => d.id === found.doctorId);
      if (doc?.hospitalId && !form.getValues('hospitalId')) {
        form.setValue('hospitalId', doc.hospitalId, { shouldDirty: true });
        flags.hospitalId = true;
        setSuggestion(null);
      }
    } else if (found.doctorName && !values.doctorId) {
      setDoctorSuggestion(found.doctorName);
    }
    for (const key of ['reason', 'diagnosis', 'notes'] as const) {
      const v = found[key];
      if (v && !values[key].trim()) {
        form.setValue(key, v, { shouldDirty: true });
        flags[key] = true;
      }
    }
    if (found.department && !values.department.trim()) {
      form.setValue('department', found.department, { shouldDirty: true });
      flags.department = true;
    }
    if (found.feePaise && values.expenses.length === 0) {
      form.setValue(
        'expenses',
        [{ key: newId(), category: 'consultation', amount: found.feePaise }],
        { shouldDirty: true },
      );
      toast.info('Detected a fee and added it as an expense — please check.');
    }
    let medicinesAdded = 0;
    if (found.medicines?.length && values.medicines.length === 0) {
      form.setValue('medicines', found.medicines, { shouldDirty: true });
      medicinesAdded = found.medicines.length;
    }
    if (Object.keys(flags).length > 0) setDetected((d) => ({ ...d, ...flags }));
    const filled =
      Object.keys(flags).length +
      (found.feePaise && values.expenses.length === 0 ? 1 : 0) +
      medicinesAdded;
    return filled;
  };

  useEffect(() => {
    hospitalsRef.current = hospitals.data ?? [];
    doctorsRef.current = doctors.data ?? [];
  });

  // 1. Pick up images returned by /scan.
  useEffect(() => {
    if (scanned.length === 0) return;
    const batch = useScanStore.getState().take();
    const next = [...form.getValues('docs')];
    for (const r of batch) {
      next.push({
        key: newId(),
        existingId: null,
        uri: r.uri,
        mimeType: r.mimeType,
        type: defaultDocType(next),
        ocrText: null,
      });
    }
    form.setValue('docs', next, { shouldDirty: true });
  }, [scanned, form]);

  // 2. OCR each new image draft once and keep the text on the draft.
  useEffect(() => {
    for (const d of docs) {
      if (d.existingId || d.ocrText !== null || d.mimeType === 'application/pdf') continue;
      if (attempted.current.has(d.key)) continue;
      attempted.current.add(d.key);

      void recognizeText(d.uri).then((text) => {
        const current = form.getValues('docs');
        const doc = current.find((x) => x.key === d.key);
        if (!doc) return; // removed while OCR was running
        form.setValue(
          'docs',
          current.map((x) => (x.key === d.key ? { ...x, ocrText: text } : x)),
          { shouldDirty: true },
        );
        if (!text.trim() && doc.type === 'op_ticket') {
          toast.info(
            'Could not read any text on this photo. Try a clearer one, or type the details.',
          );
        }
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docs]);

  // 3. Mine OP-ticket text for fields. Runs when the text arrives AND when a photo's type is
  // changed to "OP ticket" afterwards (the first photo is not always the ticket).
  useEffect(() => {
    for (const d of docs) {
      if (d.existingId || d.type !== 'op_ticket' || !d.ocrText?.trim()) continue;
      if (extracted.current.has(d.key)) continue;
      extracted.current.add(d.key);
      const filled = applyExtraction(d.ocrText);
      if (filled > 0) toast.success('Filled in details from the OP ticket. Please check them.');
      else toast.info('Read the ticket but found no new details to fill in.');
      if (filled < 2 && aiTicketAvailable()) setAiDoc(d.key);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docs]);

  const runAi = () => {
    const doc = form.getValues('docs').find((x) => x.key === aiDoc);
    if (!doc || aiBusy) return;
    setAiBusy(true);
    readTicketWithAi(doc.uri, form.getValues('reason') || undefined)
      .then(({ fields, transcript, suggestions }) => {
        setAiSuggestions(suggestions);
        // Match the names it read against the saved hospitals and doctors first.
        const lines = [fields.hospitalName, fields.doctorName, transcript].filter(Boolean);
        const matched = extractOpTicketFields(
          lines.join('\n'),
          hospitalsRef.current,
          doctorsRef.current,
        );
        const merged: ExtractedFields = { ...fields };
        if (matched.hospitalId) {
          merged.hospitalId = matched.hospitalId;
          delete merged.hospitalName;
        }
        if (matched.doctorId) {
          merged.doctorId = matched.doctorId;
          delete merged.doctorName;
        }
        const filled = applyFound(merged);
        setAiDoc(null);
        if (filled > 0) toast.success('Filled in details read by AI. Please check them.');
        else toast.info('The AI could not find any new details on this photo.');
      })
      .catch(() =>
        toast.error('Could not read the photo with AI. Check the internet and try again.'),
      )
      .finally(() => setAiBusy(false));
  };

  return {
    aiSuggestions,
    aiOffer: aiDoc ? { busy: aiBusy, run: runAi, dismiss: () => setAiDoc(null) } : null,
    detected,
    hospitalSuggestion: suggestion,
    dismissSuggestion: () => setSuggestion(null),
    doctorSuggestion,
    dismissDoctorSuggestion: () => setDoctorSuggestion(null),
  };
}
