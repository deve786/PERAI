/**
 * Health records on PERAI's one backup account.
 *
 * Signing in to PERAI backup also turns on health backup, and "Back up now" backs
 * both up, so there is one account and one button. Health records are encrypted
 * on the phone with a key opened by the same password.
 */
import { getDb } from '@cv/db/client';
import { cloudAccount, describeFailure, runCloudBackup, signInCloud } from '@cv/features/cloud/service';

/** Opens the health data key with the account password. Resolves whether a cloud copy already exists. */
export async function connectHealthBackup(email: string, password: string): Promise<{ hasBackup: boolean }> {
  return signInCloud(email, password);
}

export type HealthBackupOutcome = 'done' | 'not-connected';

/** Backs up health records if they are connected. Throws a readable message when it fails. */
export async function backUpHealth(): Promise<HealthBackupOutcome> {
  if (!(await cloudAccount())) return 'not-connected';
  try {
    await runCloudBackup(await getDb());
    return 'done';
  } catch (err) {
    throw new Error(describeFailure('health backup', err));
  }
}
