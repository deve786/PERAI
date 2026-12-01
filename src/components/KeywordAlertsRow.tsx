import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { listKeywords, unseenKeywordHits } from '@/sources/telegramKeywords';
import { radius, useTheme } from '@/expense/theme';
import { T } from '@/expense/ui';

/** The way into Telegram keyword alerts, with how many new matches are waiting. */
export function KeywordAlertsRow() {
  const { c } = useTheme();
  const router = useRouter();
  const [count, setCount] = useState(0);
  const [words, setWords] = useState<string[]>([]);

  useFocusEffect(
    useCallback(() => {
      let live = true;
      void Promise.all([unseenKeywordHits(), listKeywords()])
        .then(([n, ks]) => {
          if (!live) return;
          setCount(n);
          setWords(ks.map((k) => k.keyword));
        })
        .catch(() => {});
      return () => {
        live = false;
      };
    }, [])
  );

  return (
    <Pressable
      onPress={() => router.push('/telegram-alerts' as never)}
      accessibilityRole="button"
      accessibilityLabel={`Keyword alerts${count > 0 ? `, ${count} new` : ''}`}
      style={({ pressed }) => ({
        flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, padding: 14,
        borderRadius: radius.lg, borderWidth: 1, borderColor: c.line, backgroundColor: c.card, opacity: pressed ? 0.7 : 1,
      })}
    >
      <Ionicons name="notifications-outline" size={22} color={c.accent} />
      <View style={{ flex: 1 }}>
        <T size={15} weight="700">Keyword alerts</T>
        <T size={13} sub numberOfLines={1}>
          {words.length > 0 ? `Watching: ${words.join(', ')}` : 'Get told when a post mentions a word you set'}
        </T>
      </View>
      {count > 0 ? (
        <View style={{ minWidth: 24, height: 24, borderRadius: 12, paddingHorizontal: 7, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
          <T size={12} weight="700" style={{ color: c.inkText }}>{count}</T>
        </View>
      ) : null}
      <Ionicons name="chevron-forward" size={18} color={c.faint} />
    </Pressable>
  );
}
