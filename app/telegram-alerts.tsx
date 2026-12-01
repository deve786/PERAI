import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { getSetting, setSetting } from '@/db/queries';
import { notificationsAllowed } from '@/reminders';
import { FOUND_IN_LABEL, parseKeywords, snippetAround } from '@/sources/keywordLogic';
import {
  addKeywords,
  listKeywordHits,
  listKeywords,
  markKeywordHitsSeen,
  removeKeyword,
  scanTelegramKeywords,
  type Keyword,
  type KeywordHit,
} from '@/sources/telegramKeywords';
import { shortDate, timeLabel } from '@/format';
import { FONTS, radius, useTheme } from '@/expense/theme';
import { Button, Card, Chip, Empty, Row, Screen, T, TopBar } from '@/expense/ui';

/**
 * Keyword alerts for Telegram. Set words to watch for; any saved post whose
 * text, photo text or PDF text contains one is listed here, and a new one
 * also sends a notification.
 */
export default function TelegramAlertsScreen() {
  const { c } = useTheme();
  const router = useRouter();
  const [keywords, setKeywords] = useState<Keyword[]>([]);
  const [hits, setHits] = useState<KeywordHit[]>([]);
  const [draft, setDraft] = useState('');
  const [filter, setFilter] = useState<string | null>(null);
  const [alertsOn, setAlertsOn] = useState(true);
  const [notifyBlocked, setNotifyBlocked] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [ks, hs, setting, allowed] = await Promise.all([
        listKeywords(),
        listKeywordHits(),
        getSetting('telegram_keyword_alerts'),
        notificationsAllowed(false),
      ]);
      setKeywords(ks);
      setHits(hs);
      setAlertsOn(setting !== 'off');
      setNotifyBlocked(!allowed);
      // Opening the screen is seeing them.
      await markKeywordHitsSeen();
    } catch (err) {
      console.warn('Could not load keyword alerts:', err);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const add = async () => {
    const words = parseKeywords(draft);
    if (words.length === 0 || busy) return;
    setBusy(true);
    try {
      await addKeywords(words);
      setDraft('');
      // The first keyword is when an alert starts to matter: ask then.
      setNotifyBlocked(!(await notificationsAllowed(true)));
      await load();
    } finally {
      setBusy(false);
    }
  };

  const remove = async (k: string) => {
    await removeKeyword(k);
    if (filter && filter.toLowerCase() === k.toLowerCase()) setFilter(null);
    await load();
  };

  const toggleAlerts = async () => {
    const next = !alertsOn;
    setAlertsOn(next);
    await setSetting('telegram_keyword_alerts', next ? 'on' : 'off');
    if (next) setNotifyBlocked(!(await notificationsAllowed(true)));
  };

  const checkNow = async () => {
    setBusy(true);
    try {
      await scanTelegramKeywords({ notify: false });
      await load();
    } finally {
      setBusy(false);
    }
  };

  const shown = filter ? hits.filter((h) => h.keyword.toLowerCase() === filter.toLowerCase()) : hits;
  const countFor = (k: string) => hits.filter((h) => h.keyword.toLowerCase() === k.toLowerCase()).length;

  const header = (
    <View style={{ gap: 14, marginBottom: 6 }}>
      <Card style={{ gap: 12 }}>
        <T size={15} weight="700">Keywords to watch</T>
        <T size={13} sub>
          Any Telegram post with one of these words in its message, photo or PDF shows below, and new ones send a notification. Add several at once with commas.
        </T>
        <Row style={{ gap: 8, alignItems: 'center' }}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            onSubmitEditing={() => void add()}
            placeholder="e.g. cargo, Kochi, vacancy"
            placeholderTextColor={c.faint}
            returnKeyType="done"
            accessibilityLabel="New keywords"
            style={[styles.input, { borderColor: c.border, backgroundColor: c.card, color: c.text }]}
          />
          <Button title="Add" onPress={() => void add()} disabled={!draft.trim() || busy} />
        </Row>
        {keywords.length > 0 ? (
          <View style={styles.chips}>
            {keywords.map((k) => (
              <Pressable
                key={k.id}
                onPress={() => void remove(k.keyword)}
                accessibilityRole="button"
                accessibilityLabel={`Remove keyword ${k.keyword}`}
                style={({ pressed }) => [styles.kw, { backgroundColor: c.accentSoft, opacity: pressed ? 0.6 : 1 }]}
              >
                <T size={14} weight="600" style={{ color: c.accent }}>{k.keyword}</T>
                <Ionicons name="close" size={14} color={c.accent} />
              </Pressable>
            ))}
          </View>
        ) : null}

        <Pressable
          onPress={() => void toggleAlerts()}
          accessibilityRole="switch"
          accessibilityState={{ checked: alertsOn }}
          style={({ pressed }) => [styles.checkRow, { opacity: pressed ? 0.6 : 1 }]}
        >
          <View style={[styles.box, { borderColor: alertsOn ? c.accent : c.border, backgroundColor: alertsOn ? c.accent : 'transparent' }]}>
            {alertsOn ? <Ionicons name="checkmark" size={15} color={c.inkText} /> : null}
          </View>
          <T size={15} style={{ flex: 1 }}>Send a notification for new matches</T>
        </Pressable>
        {alertsOn && notifyBlocked ? (
          <T size={13} style={{ color: c.warn }}>
            Notifications are turned off for this app in your phone settings, so matches only show here.
          </T>
        ) : null}
        <T size={12} sub>
          Checked each time Telegram syncs, which happens every few minutes while the app is open and when you come back to it.
        </T>
      </Card>

      {hits.length > 0 ? (
        <Row style={{ flexWrap: 'wrap' }}>
          <Chip label={`All ${hits.length}`} active={filter === null} onPress={() => setFilter(null)} />
          {keywords.filter((k) => countFor(k.keyword) > 0).map((k) => (
            <Chip
              key={k.id}
              label={`${k.keyword} ${countFor(k.keyword)}`}
              active={filter?.toLowerCase() === k.keyword.toLowerCase()}
              onPress={() => setFilter(k.keyword)}
            />
          ))}
        </Row>
      ) : null}
    </View>
  );

  return (
    <Screen>
      <TopBar
        title="Telegram alerts"
        onBack={() => router.back()}
        right={busy ? <ActivityIndicator color={c.accent} /> : (
          <Pressable onPress={() => void checkNow()} hitSlop={8} accessibilityRole="button" accessibilityLabel="Check again">
            <Ionicons name="refresh" size={20} color={c.accent} />
          </Pressable>
        )}
      />
      <FlatList
        data={shown}
        keyExtractor={(h) => h.id}
        ListHeaderComponent={header}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item: h }) => {
          const expanded = open === h.id;
          return (
            <Pressable
              onPress={() => setOpen(expanded ? null : h.id)}
              accessibilityRole="button"
              style={({ pressed }) => [styles.hit, { backgroundColor: c.card, borderColor: h.seen ? c.line : c.accent, opacity: pressed ? 0.75 : 1 }]}
            >
              <Row style={{ justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <View style={[styles.tag, { backgroundColor: c.accentSoft }]}>
                  <T size={12} weight="700" style={{ color: c.accent }}>{h.keyword}</T>
                </View>
                <T size={12} sub numberOfLines={1} style={{ flex: 1 }}>
                  {FOUND_IN_LABEL[h.foundIn]} · {h.channelName}
                </T>
                <T size={12} sub>{shortDate(h.messageDate)} {timeLabel(h.messageDate)}</T>
              </Row>
              <T size={14} style={{ marginTop: 8, lineHeight: 20 }} numberOfLines={expanded ? undefined : 3}>
                {expanded ? h.messageText.replace(/https?:\/\/\S+/g, '').trim() : snippetAround(h.messageText, h.keyword, 90)}
              </T>
              <T size={12} sub style={{ marginTop: 6 }}>{expanded ? 'Tap to close' : 'Tap to read all'}</T>
            </Pressable>
          );
        }}
        ListEmptyComponent={
          <Empty
            icon="notifications-outline"
            title={keywords.length === 0 ? 'No keywords yet' : 'No matches yet'}
            hint={
              keywords.length === 0
                ? 'Add a word above to be told when a Telegram post mentions it.'
                : 'Posts that mention your keywords will show here.'
            }
          />
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 48, gap: 10 },
  input: { flex: 1, minHeight: 46, borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: 12, fontFamily: FONTS.sans, fontSize: 15 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  kw: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 34, paddingHorizontal: 12, borderRadius: 999 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  hit: { borderRadius: radius.lg, borderWidth: 1, padding: 14 },
  tag: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999 },
});
