import { useRouter } from 'expo-router';
import { Pressable } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { EmptyState, Screen } from '@cv/components/ui';
import { useDbQuery } from '@cv/db/useDbQuery';
import { listReadyJobs } from '@cv/features/ai/queries';
import { Sparkles } from 'lucide-react-native';
import { DOC_TYPE_META } from '@cv/lib/docTypes';
import { formatDisplayDate } from '@cv/lib/dates';

export default function ReviewQueue() {
  const router = useRouter();
  const ready = useDbQuery((db) => listReadyJobs(db), []);
  const items = ready.data ?? [];
  return (
    <Screen noTopInset>
      {items.length === 0 ? (
        <EmptyState
          icon={Sparkles}
          title="Nothing to review"
          body="Papers the app has read will wait here for you to check."
        />
      ) : (
        items.map(({ job, doc, profileName }) => (
          <Pressable
            key={job.id}
            accessibilityRole="button"
            onPress={() => router.push(`/carevault/review/${job.id}`)}
            className="min-h-16 justify-center gap-0.5 rounded-card border border-neutral-200 bg-white px-4 py-3 active:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900"
          >
            <Text className="text-base font-semibold text-neutral-900 dark:text-neutral-50">
              {DOC_TYPE_META[doc.type].label}
            </Text>
            <Text className="text-sm text-neutral-500 dark:text-neutral-400">
              {profileName} · {formatDisplayDate(doc.createdAt.slice(0, 10))}
            </Text>
          </Pressable>
        ))
      )}
    </Screen>
  );
}
