import { useLocalSearchParams } from 'expo-router';

import { ChatView } from '@cv/features/assistant/ChatView';

export default function ChatScreen() {
  const p = useLocalSearchParams<{
    threadId: string;
    q?: string;
    context?: string;
    explain?: string;
  }>();
  return <ChatView threadId={p.threadId} q={p.q} context={p.context} explain={p.explain} />;
}
