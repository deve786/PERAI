import { useRouter } from 'expo-router';
import { History, Plus } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useThemeColors } from '@cv/components/ui';
import { ChatView } from '@cv/features/assistant/ChatView';

/** Always-available Ask tab: a new chat by default, history one tap away. */
export default function AskTab() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const colors = useThemeColors();
  const [chatKey, setChatKey] = useState(0);
  return (
    <View className="flex-1 bg-neutral-50 dark:bg-neutral-950" style={{ paddingTop: insets.top }}>
      <View className="flex-row items-center justify-between px-4 pb-2 pt-4">
        <Text
          accessibilityRole="header"
          className="text-2xl font-bold text-neutral-900 dark:text-neutral-50"
        >
          Ask
        </Text>
        <View className="flex-row gap-1">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="New chat"
            onPress={() => setChatKey((k) => k + 1)}
            className="h-12 w-12 items-center justify-center"
          >
            <Plus size={24} color={colors.text} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Chat history"
            onPress={() => router.push('/carevault/assistant')}
            className="h-12 w-12 items-center justify-center"
          >
            <History size={24} color={colors.text} />
          </Pressable>
        </View>
      </View>
      <ChatView key={chatKey} threadId="new" inTab />
    </View>
  );
}
