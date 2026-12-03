import { File } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

import type { Db } from '@cv/db/client';
import { doctorSummaries } from '@cv/db/schema';
import { fileFromRelative, writeBytes } from '@cv/lib/files';
import { newId, nowIso } from '@cv/lib/ids';

import { buildSummaryHtml, type SummaryData, type SummaryOptions } from './model';

/** Renders the PDF on the phone, keeps a private copy in the summary history, returns its path. */
export async function generateSummaryPdf(
  db: Db,
  profileId: string,
  data: SummaryData,
  o: SummaryOptions,
): Promise<string> {
  const { uri } = await Print.printToFileAsync({
    html: buildSummaryHtml(data, o),
    width: 595,
    height: 842,
  });
  const id = newId();
  const rel = `summaries/${id}.pdf`;
  writeBytes(rel, new File(uri).bytesSync());
  new File(uri).delete();
  const now = nowIso();
  await db.insert(doctorSummaries).values({
    id,
    createdAt: now,
    updatedAt: now,
    profileId,
    filePath: rel,
    optionsJson: JSON.stringify(o),
  });
  return rel;
}

export async function shareSummary(relativePath: string): Promise<void> {
  await Sharing.shareAsync(fileFromRelative(relativePath).uri, {
    mimeType: 'application/pdf',
    dialogTitle: 'Share doctor summary',
  });
}
