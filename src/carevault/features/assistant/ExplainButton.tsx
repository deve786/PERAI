import { useRouter } from 'expo-router';
import { Sparkles } from 'lucide-react-native';
import { Pressable } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { strings } from '@cv/lib/strings';

import { aiBackendConfigured } from '../ai/config';

interface Props {
  /** The question asked for the person. */
  question: string;
  /** The record being looked at (redacted before sending). */
  context?: string;
  /** A general term: its explanation is cached on the phone so repeat taps use no quota. */
  term?: string;
  label?: string;
}

/** "Explain" — opens the assistant with a ready question and the record as context. */
export function ExplainButton({
  question,
  context,
  term,
  label = strings.assistant.explain,
}: Props) {
  const router = useRouter();
  if (!aiBackendConfigured()) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label} (AI)`}
      onPress={() =>
        router.push({
          pathname: '/carevault/assistant/[threadId]',
          params: {
            threadId: 'new',
            q: question,
            ...(context ? { context: context.slice(0, 3500) } : {}),
            explain: term ?? question,
          },
        })
      }
      className="min-h-10 flex-row items-center gap-1 self-start rounded-full border border-accent px-3"
    >
      <Sparkles size={16} color="#0F9D8A" />
      <Text className="text-sm font-medium text-accent">{label}</Text>
    </Pressable>
  );
}
