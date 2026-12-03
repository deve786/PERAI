import { useRouter } from 'expo-router';
import { ChevronRight, Sparkles } from 'lucide-react-native';
import { Pressable } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { useDbQuery } from '@cv/db/useDbQuery';
import { strings } from '@cv/lib/strings';

import { listReadyJobs } from '../queries';

/** Home banner: documents the AI has read that still need the user's confirmation. */
export function ReviewBanner() {
  const router = useRouter();
  const ready = useDbQuery((db) => listReadyJobs(db), []);
  const n = ready.data?.length ?? 0;
  if (n === 0) return null;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push('/carevault/review')}
      className="min-h-14 flex-row items-center gap-3 rounded-card bg-teal-700 px-4 py-3 active:bg-teal-800"
    >
      <Sparkles size={22} color="#FFFFFF" />
      <Text className="flex-1 text-base font-semibold text-white">
        {strings.ai.reviewBanner(n)}
      </Text>
      <ChevronRight size={20} color="#FFFFFF" />
    </Pressable>
  );
}
