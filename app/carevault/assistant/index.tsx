import { useRouter } from 'expo-router';
import { MessageCircle, Pin, Plus } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { Button, EmptyState, PickerSheet, Screen } from '@cv/components/ui';
import { useDb } from '@cv/db/DbProvider';
import type { ChatThread } from '@cv/db/schema';
import { useDbQuery } from '@cv/db/useDbQuery';
import { deleteThread, listThreads, setPinned } from '@cv/features/assistant/chatQueries';
import { useCurrentProfile } from '@cv/features/profiles/hooks';
import { formatDisplayDate } from '@cv/lib/dates';
import { strings } from '@cv/lib/strings';

export default function AssistantThreads() {
  const router = useRouter();
  const db = useDb();
  const profile = useCurrentProfile();
  const threads = useDbQuery((d) => listThreads(d, profile?.id ?? ''), [profile?.id]);
  const [menu, setMenu] = useState<ChatThread | null>(null);
  const list = threads.data ?? [];

  return (
    <Screen noTopInset>
      <Button
        title="New chat"
        icon={Plus}
        fullWidth
        onPress={() =>
          router.push({ pathname: '/carevault/assistant/[threadId]', params: { threadId: 'new' } })
        }
      />
      {list.length === 0 ? (
        <EmptyState
          icon={MessageCircle}
          title={strings.assistant.emptyTitle}
          body={strings.assistant.emptyBody.replace(' Try one of these:', '')}
        />
      ) : null}
      {list.map((t) => (
        <Pressable
          key={t.id}
          accessibilityRole="button"
          accessibilityHint="Long press to pin or delete"
          onPress={() =>
            router.push({ pathname: '/carevault/assistant/[threadId]', params: { threadId: t.id } })
          }
          onLongPress={() => setMenu(t)}
          className="min-h-16 flex-row items-center gap-3 rounded-card border border-neutral-200 bg-white px-4 py-3 dark:border-neutral-800 dark:bg-neutral-900"
        >
          {t.pinned ? (
            <Pin size={18} color="#3E7A5A" />
          ) : (
            <MessageCircle size={18} color="#6B7280" />
          )}
          <View className="flex-1">
            <Text
              numberOfLines={1}
              className="text-base font-semibold text-neutral-900 dark:text-neutral-50"
            >
              {t.title}
            </Text>
            <Text className="text-sm text-neutral-500">
              {formatDisplayDate((t.lastMessageAt ?? t.createdAt).slice(0, 10))}
            </Text>
          </View>
        </Pressable>
      ))}
      <Text className="text-center text-xs text-neutral-500">
        Long-press a chat to pin or delete it.
      </Text>
      <PickerSheet
        visible={menu !== null}
        onClose={() => setMenu(null)}
        title={menu?.title ?? ''}
        options={[
          { id: 'pin', label: menu?.pinned ? 'Unpin' : 'Pin to top' },
          { id: 'delete', label: 'Delete chat' },
        ]}
        onPick={(id) => {
          const t = menu;
          setMenu(null);
          if (!t) return;
          if (id === 'pin') void setPinned(db, t.id, !t.pinned);
          if (id === 'delete') void deleteThread(db, t.id);
        }}
      />
    </Screen>
  );
}
