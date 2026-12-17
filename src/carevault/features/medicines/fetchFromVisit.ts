import type { Db } from '@cv/db/client';
import { getVisitFormValues } from '../visits/saveVisit';
import { listVisitDocuments, saveDocumentOcr } from '../documents/queries';
import { uriFor } from '../documents/storage';
import { aiTicketAvailable, readTicketWithAi, type Suggestion } from '../ocr/aiTicket';
import { recognizeText } from '../ocr/recognize';
import { findMedicinesInText } from './fromText';
import type { MedicineDraft } from './model';

/** Same medicine written twice (on the notes and on the paper) is added once. */
function unique(drafts: MedicineDraft[], existing: string[]): MedicineDraft[] {
  const seen = new Set(existing.map((n) => n.trim().toLowerCase()));
  return drafts.filter((d) => {
    const key = d.name.trim().toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Looks for medicines on a SAVED visit: its notes and the text already read from its papers
 * (reading any paper that has not been read yet, on the phone). Nothing leaves the phone.
 */
export async function fetchMedicinesOnDevice(
  db: Db,
  visitId: string,
  alreadyHave: string[],
): Promise<MedicineDraft[]> {
  const found: MedicineDraft[] = [];
  const values = await getVisitFormValues(db, visitId);
  if (values) found.push(...findMedicinesInText(`${values.notes}\n${values.reason}`));

  const docs = await listVisitDocuments(db, visitId);
  for (const d of docs) {
    if (d.mimeType === 'application/pdf') continue;
    let text = d.ocrText;
    if (text === null || text === undefined) {
      text = await recognizeText(uriFor(d.filePath));
      if (text) await saveDocumentOcr(db, d.id, text);
    }
    if (text) found.push(...findMedicinesInText(text));
  }
  return unique(found, alreadyHave);
}

export const canReadWithAi = aiTicketAvailable;

/** Sends ONE paper (the OP ticket or prescription if there is one) to Gemini. Only on a tap. */
export async function fetchMedicinesWithAi(
  db: Db,
  visitId: string,
  alreadyHave: string[],
): Promise<{ drafts: MedicineDraft[]; suggestions: Suggestion[] }> {
  const docs = (await listVisitDocuments(db, visitId)).filter(
    (d) => d.mimeType !== 'application/pdf',
  );
  const pick =
    docs.find((d) => d.type === 'op_ticket') ??
    docs.find((d) => d.type === 'prescription') ??
    docs[0];
  if (!pick) return { drafts: [], suggestions: [] };
  const values = await getVisitFormValues(db, visitId);
  const { fields, suggestions } = await readTicketWithAi(uriFor(pick.filePath), values?.reason);
  return { drafts: unique(fields.medicines ?? [], alreadyHave), suggestions };
}
