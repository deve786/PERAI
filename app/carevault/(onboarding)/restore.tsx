import { Text } from '@cv/components/ui/Text';

import { Screen } from '@cv/components/ui';
import { CloudRestoreForm } from '@cv/features/cloud/components/CloudRestoreForm';

/** On a new phone: restore everything from the cloud backup instead of starting empty. */
export default function RestoreFromCloud() {
  return (
    <Screen>
      <Text className="text-2xl font-bold text-neutral-900 dark:text-neutral-50">
        Restore from cloud backup
      </Text>
      <Text className="text-base text-neutral-600 dark:text-neutral-400">
        Enter the recovery key you saved when you turned on cloud backup. Your records, documents
        and settings come back on this phone.
      </Text>
      <CloudRestoreForm onDone={() => undefined} warnReplace={false} />
    </Screen>
  );
}
