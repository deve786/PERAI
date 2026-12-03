import { useRouter } from 'expo-router';
import { Pressable } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { useDb } from '@cv/db/DbProvider';
import { useIsOnline } from '@cv/lib/network';
import { strings } from '@cv/lib/strings';

import { chipFor } from '../jobPlan';
import { retryJob } from '../queries';
import { useAiRunState } from '../runState';
import type { AiJob } from '@cv/db/schema';

const LABEL = {
  reading: strings.ai.chipReading,
  ready: strings.ai.chipReady,
  failed: strings.ai.chipFailed,
  offline: strings.ai.chipOffline,
} as const;

const STYLE = {
  reading: 'bg-neutral-200 dark:bg-neutral-700',
  ready: 'bg-teal-100 dark:bg-teal-900',
  failed: 'bg-red-100 dark:bg-red-900',
  offline: 'bg-amber-100 dark:bg-amber-900',
} as const;

/** Status of AI reading for one document: Reading… / Ready to review / Couldn't read / Offline. */
export function AiStatusChip({ job, reviewed }: { job?: AiJob; reviewed: boolean }) {
  const online = useIsOnline();
  const db = useDb();
  const router = useRouter();
  const state = chipFor(job, reviewed, online);
  if (!state || !job) return null;

  const onPress = () => {
    if (state === 'ready') router.push(`/carevault/review/${job.id}`);
    if (state === 'failed') void retryJob(db, job.id).then(() => useAiRunState.getState().bump());
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={LABEL[state]}
      disabled={state === 'reading' || state === 'offline'}
      onPress={onPress}
      className={`min-h-8 justify-center self-start rounded-full px-3 py-1 ${STYLE[state]}`}
    >
      <Text className="text-sm font-medium text-neutral-900 dark:text-neutral-50">
        {LABEL[state]}
      </Text>
    </Pressable>
  );
}
