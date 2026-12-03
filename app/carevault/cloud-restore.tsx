import { useRouter } from 'expo-router';
import { Text } from '@cv/components/ui/Text';

import { Screen } from '@cv/components/ui';
import { CloudRestoreForm } from '@cv/features/cloud/components/CloudRestoreForm';

export default function CloudRestore() {
  const router = useRouter();
  return (
    <Screen noTopInset>
      <Text className="text-base text-neutral-700 dark:text-neutral-300">
        Sign in with your cloud backup email and password. The data on this phone is replaced by the
        cloud backup.
      </Text>
      <CloudRestoreForm onDone={() => router.replace('/carevault')} />
    </Screen>
  );
}
