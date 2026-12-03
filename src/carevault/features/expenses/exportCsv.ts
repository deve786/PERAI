import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import type { Db } from '@cv/db/client';

import { buildExpensesCsv } from './csv';
import { expensesForYear } from './queries';

/** Writes a year of expenses to a temp CSV, opens the share sheet, then removes the temp file. */
export async function exportExpensesCsv(
  db: Db,
  profileId: string | null,
  year: string,
): Promise<'shared' | 'unavailable' | 'empty'> {
  const rows = await expensesForYear(db, profileId, year);
  if (rows.length === 0) return 'empty';
  if (!(await Sharing.isAvailableAsync())) return 'unavailable';

  const file = new File(Paths.cache, `carevault-expenses-${year}.csv`);
  if (file.exists) file.delete();
  file.create();
  await file.write(buildExpensesCsv(rows));
  try {
    await Sharing.shareAsync(file.uri, {
      mimeType: 'text/csv',
      dialogTitle: `Expenses ${year}`,
      UTI: 'public.comma-separated-values-text',
    });
  } finally {
    try {
      file.delete();
    } catch {
      // temp file already gone
    }
  }
  return 'shared';
}
