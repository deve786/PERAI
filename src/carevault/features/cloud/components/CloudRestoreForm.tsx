import { useState } from 'react';

import { useDbReload } from '@cv/db/DbProvider';
import { confirmAsync } from '@cv/lib/confirm';
import { useAppStore } from '@cv/store/app';
import { toast } from '@cv/store/toast';

import { restoreFromCloud, type RestoreStep } from '../service';
import { CredentialsForm } from './CredentialsForm';

const STEP: Record<RestoreStep, string> = {
  signin: 'Signing in…',
  database: 'Downloading your records…',
  files: 'Downloading your documents…',
  replace: 'Putting everything in place…',
};

/** Sign in, then download and replace this phone's data with the cloud backup. */
export function CloudRestoreForm({
  onDone,
  warnReplace = true,
}: {
  onDone: () => void;
  warnReplace?: boolean;
}) {
  const reload = useDbReload();
  const [step, setStep] = useState<string | null>(null);

  return (
    <CredentialsForm
      submitLabel="Restore"
      busyText={step}
      onSubmit={async (email, password) => {
        if (
          warnReplace &&
          !(await confirmAsync(
            'Replace the data on this phone?',
            'Everything currently in CareVault on this phone will be replaced by the cloud backup.',
            'Restore',
            true,
          ))
        )
          return;
        try {
          await restoreFromCloud(email, password, (s, d) =>
            setStep(`${STEP[s]}${d ? ` ${d}` : ''}`),
          );
        } finally {
          setStep(null);
        }
        await reload();
        useAppStore.getState().bumpDataVersion();
        toast.success('Restored from cloud backup');
        onDone();
      }}
    />
  );
}
