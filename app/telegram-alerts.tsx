import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Platform, Pressable, StyleSheet, Switch, TextInput, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { getSetting, setSetting } from '@/db/queries';
import { notificationsAllowed } from '@/reminders';
import { showDialog } from '@/dialogStore';
import { checkAndSyncTelegram } from '@/sources/telegramAutoSync';
import { disableServerPush, enableServerPush, lastPushError, serverPushWanted, type ServerPushState } from '@/sources/serverPush';
import { dayEnd, dayStart, FOUND_IN_LABEL, groupByPost, parseKeywords, snippetAround, windowStatus, type WindowStatus } from '@/sources/keywordLogic';
import { addDays, prettyDate, toStr, todayStr, fromStr } from '@/expense/dates';
import {
  addKeywords,
  listKeywordHits,
  listKeywords,
  markKeywordHitsSeen,
  removeKeyword,
  setKeywordEnabled,
  scanTelegramKeywords,
  updateKeywordWindow,
  type Keyword,
  type KeywordHit,
} from '@/sources/telegramKeywords';
import { shortDate, timeLabel } from '@/format';
import { FONTS, radius, useTheme } from '@/expense/theme';
import { ActionBar, Button, Card, Chip, Empty, Label, Row, Screen, Segmented, T, TopBar } from '@/expense/ui';

type WindowMode = 'open' | 'range';
interface WindowDraft {
  mode: WindowMode;
  /** YYYY-MM-DD */
  from: string;
  to: string;
}

const MODES: { key: WindowMode; label: string }[] = [
  { key: 'open', label: 'From now on' },
  { key: 'range', label: 'Between dates' },
];

const newWindow = (): WindowDraft => ({ mode: 'open', from: todayStr(), to: addDays(todayStr(), 7) });

/** What a keyword's dates read as in the list. */
function windowLabel(k: Keyword): string {
  if (!k.starts_at && !k.ends_at) return 'All posts';
  const from = k.starts_at ? prettyDate(toStr(new Date(k.starts_at))) : null;
  if (!k.ends_at) return from ? `From ${from} on` : 'All posts';
  const to = prettyDate(toStr(new Date(k.ends_at)));
  return from ? `${from} – ${to}` : `Until ${to}`;
}

const STATUS_LABEL: Record<WindowStatus, string> = { active: 'Watching', upcoming: 'Starts later', ended: 'Ended' };

/** From now on, or a date range: the same control for adding and for changing a keyword. */
function WindowPicker({ value, onChange }: { value: WindowDraft; onChange: (w: WindowDraft) => void }) {
  const [picking, setPicking] = useState<'from' | 'to' | null>(null);
  return (
    <View style={{ gap: 10 }}>
      <Segmented options={MODES} value={value.mode} onChange={(mode) => onChange({ ...value, mode })} />
      {value.mode === 'range' ? (
        <Row style={{ flexWrap: 'wrap' }}>
          <Chip label={`From ${prettyDate(value.from)}`} icon="calendar-outline" active={picking === 'from'} onPress={() => setPicking(picking === 'from' ? null : 'from')} />
          <Chip label={`To ${prettyDate(value.to)}`} icon="calendar-outline" active={picking === 'to'} onPress={() => setPicking(picking === 'to' ? null : 'to')} />
        </Row>
      ) : null}
      {picking ? (
        <DateTimePicker
          value={fromStr(picking === 'from' ? value.from : value.to)}
          mode="date"
          display={Platform.OS === 'ios' ? 'inline' : 'default'}
          onChange={(event, d) => {
            const which = picking;
            if (Platform.OS !== 'ios') setPicking(null);
            if (!d || event.type === 'dismissed') return;
            const day = toStr(d);
            // The end never comes before the start.
            if (which === 'from') onChange({ ...value, from: day, to: value.to < day ? day : value.to });
            else onChange({ ...value, to: day, from: value.from > day ? day : value.from });
          }}
        />
      ) : null}
    </View>
  );
}

/** The stored window for a draft. "From now on" keeps an open keyword's own start when it is edited. */
function toStored(w: WindowDraft, keep?: Keyword): { startsAt: string | null; endsAt: string | null } {
  if (w.mode === 'open') {
    return { startsAt: keep && !keep.ends_at ? keep.starts_at : new Date().toISOString(), endsAt: null };
  }
  return { startsAt: dayStart(fromStr(w.from)), endsAt: dayEnd(fromStr(w.to)) };
}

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
  const [busy, setBusy] = useState(false);
  // Instant alerts from the server (see src/sources/serverPush.ts).
  const [serverState, setServerState] = useState<ServerPushState>('off');
  const [serverBusy, setServerBusy] = useState(false);
  const [addWindow, setAddWindow] = useState<WindowDraft>(newWindow);
  const [editing, setEditing] = useState<Keyword | null>(null);
  const [editWindow, setEditWindow] = useState<WindowDraft>(newWindow);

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
      setServerState((await serverPushWanted()) ? 'on' : 'off');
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
      await addKeywords(words, toStored(addWindow));
      setDraft('');
      setAddWindow(newWindow());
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

  const openEdit = (k: Keyword) => {
    setEditing(k);
    setEditWindow(
      k.ends_at
        ? { mode: 'range', from: toStr(new Date(k.starts_at ?? k.created_at)), to: toStr(new Date(k.ends_at)) }
        : { mode: 'open', from: todayStr(), to: addDays(todayStr(), 7) }
    );
  };

  const saveEdit = async () => {
    if (!editing) return;
    setBusy(true);
    try {
      await updateKeywordWindow(editing.keyword, toStored(editWindow, editing));
      setEditing(null);
      await load();
    } finally {
      setBusy(false);
    }
  };

  /** Switch a keyword off or on, keeping it. The row changes at once; the work follows. */
  const toggleKeyword = async (k: Keyword) => {
    const next = k.enabled !== 1;
    setKeywords((prev) => prev.map((x) => (x.id === k.id ? { ...x, enabled: next ? 1 : 0 } : x)));
    try {
      await setKeywordEnabled(k.keyword, next);
      await load();
    } catch (err) {
      console.warn('Could not switch the keyword:', err);
      await load();
    }
  };

  const toggleServer = async () => {
    if (serverBusy) return;
    setServerBusy(true);
    try {
      if (serverState === 'on') {
        await disableServerPush();
        setServerState('off');
      } else {
        setServerState(await enableServerPush());
      }
    } catch (err) {
      console.warn('Server alerts:', err);
      setServerState('no-server');
    } finally {
      setServerBusy(false);
    }
  };

  const serverText: Record<ServerPushState, string> = {
    off: 'Off. Alerts come only when the app checks Telegram.',
    on: 'On. The server checks your channels every minute and sends a notification, even with the app closed.',
    'not-configured': 'This app has no backup server set up, so server alerts are not available.',
    'signed-out': 'Sign in under More → Backup first, so the server knows which phone is yours.',
    'no-permission': 'Notifications are blocked for this app. Allow them in your phone settings, then try again.',
    'no-push': 'This install of the app cannot receive server notifications yet. It needs the newest app install.',
    'no-server': 'The server part is not ready yet (its tables or function are missing). See the setup steps.',
  };

  const toggleAlerts = async () => {
    const next = !alertsOn;
    setAlertsOn(next);
    await setSetting('telegram_keyword_alerts', next ? 'on' : 'off');
    if (next) setNotifyBlocked(!(await notificationsAllowed(true)));
  };

  /** Fetch new posts from Telegram right now, check them against the keywords, and say what happened. */
  const checkNow = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const before = (await listKeywordHits()).length;
      const newPosts = await checkAndSyncTelegram(true);
      await scanTelegramKeywords({ notify: false });
      const after = (await listKeywordHits()).length;
      await load();
      showDialog({
        title: 'Checked Telegram',
        message:
          `${newPosts} new post${newPosts === 1 ? '' : 's'} saved from your channels.\n` +
          `${Math.max(0, after - before)} new keyword match${after - before === 1 ? '' : 'es'} found.` +
          (newPosts === 0 ? '\n\nNothing new since the last check. If a post is missing, tell Claude its channel and time.' : ''),
      });
    } catch (err) {
      showDialog({ title: 'Could not check', message: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  };

  // One card per post, with every keyword it matched.
  const posts = groupByPost(hits);
  const shown = filter ? posts.filter((p) => p.keywords.some((k) => k.toLowerCase() === filter.toLowerCase())) : posts;
  const countFor = (k: string) => hits.filter((h) => h.keyword.toLowerCase() === k.toLowerCase()).length;

  const header = (
    <View style={{ gap: 14, marginBottom: 6 }}>
      <Card style={{ gap: 12 }}>
        <T size={15} weight="700">Keywords to watch</T>
        <T size={13} sub>
          Any Telegram post with one of these words in its message, photo or PDF shows below, and new ones send a notification. Add several at once with commas, and choose from now on or between two dates.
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
        <Label style={{ marginBottom: 0 }}>Watch</Label>
        <WindowPicker value={addWindow} onChange={setAddWindow} />

        {keywords.length > 0 ? (
          <View style={{ gap: 8 }}>
            {keywords.map((k) => {
              const on = k.enabled === 1;
              const status = windowStatus({ startsAt: k.starts_at, endsAt: k.ends_at }, new Date());
              const tone = on && status === 'active' ? c.accent : c.sub;
              return (
                <View
                  key={k.id}
                  style={[styles.kwRow, { borderColor: c.line, backgroundColor: c.bg, opacity: !on ? 0.65 : status === 'ended' ? 0.7 : 1 }]}
                >
                  <Pressable
                    onPress={() => openEdit(k)}
                    accessibilityRole="button"
                    accessibilityLabel={`${k.keyword}, ${windowLabel(k)}, ${on ? STATUS_LABEL[status] : 'Switched off'}. Change dates or remove.`}
                    style={({ pressed }) => [{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, opacity: pressed ? 0.6 : 1 }]}
                  >
                    <View style={{ flex: 1, gap: 2 }}>
                      <T size={15} weight="700">{k.keyword}</T>
                      <T size={13} sub>{windowLabel(k)}{countFor(k.keyword) > 0 ? ` · ${countFor(k.keyword)} found` : ''}</T>
                    </View>
                    <View style={[styles.status, { borderColor: tone }]}>
                      <T size={12} weight="600" style={{ color: tone }}>{on ? STATUS_LABEL[status] : 'Off'}</T>
                    </View>
                  </Pressable>
                  <Switch
                    value={on}
                    onValueChange={() => void toggleKeyword(k)}
                    accessibilityLabel={`${on ? 'Switch off' : 'Switch on'} ${k.keyword}`}
                    trackColor={{ false: c.border, true: c.accent }}
                    thumbColor="#ffffff"
                  />
                </View>
              );
            })}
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
        <View style={[styles.serverBox, { borderColor: serverState === 'on' ? c.accent : c.line }]}>
          <Pressable
            onPress={() => void toggleServer()}
            accessibilityRole="switch"
            accessibilityState={{ checked: serverState === 'on' }}
            style={({ pressed }) => [styles.checkRow, { opacity: pressed ? 0.6 : 1 }]}
          >
            <View style={[styles.box, { borderColor: serverState === 'on' ? c.accent : c.border, backgroundColor: serverState === 'on' ? c.accent : 'transparent' }]}>
              {serverState === 'on' ? <Ionicons name="checkmark" size={15} color={c.inkText} /> : null}
            </View>
            <View style={{ flex: 1 }}>
              <T size={15} weight="600">Instant alerts from the server</T>
              <T size={13} sub>About a minute after a post, even with the app closed.</T>
            </View>
            {serverBusy ? <ActivityIndicator color={c.accent} /> : null}
          </Pressable>
          <T size={12} style={{ color: serverState === 'on' ? c.accent : serverState === 'off' ? c.sub : c.warn, lineHeight: 17 }}>
            {serverText[serverState]}
          </T>
          {serverState === 'no-push' && lastPushError() ? (
            <T size={11} sub style={{ lineHeight: 15 }}>Reason: {lastPushError().slice(0, 240)}</T>
          ) : null}
        </View>

        <T size={12} sub>
          Checked each time Telegram syncs, which happens every few minutes while the app is open and when you come back to it.
        </T>
      </Card>

      {hits.length > 0 ? (
        <Row style={{ flexWrap: 'wrap' }}>
          <Chip label={`All ${posts.length}`} active={filter === null} onPress={() => setFilter(null)} />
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
      <Modal visible={editing !== null} transparent animationType="slide" onRequestClose={() => setEditing(null)}>
        <View style={styles.backdrop}>
          <View style={[styles.sheet, { backgroundColor: c.bg, borderColor: c.line }]}>
            <ActionBar
              title={editing ? `“${editing.keyword}”` : ''}
              onCancel={() => setEditing(null)}
              actions={[{ label: 'Save', primary: true, onPress: () => void saveEdit(), disabled: busy }]}
            />
            <View style={{ padding: 20, gap: 14 }}>
              <T size={14} sub>When should this keyword be watched?</T>
              <WindowPicker value={editWindow} onChange={setEditWindow} />
              <Pressable
                onPress={() => {
                  const k = editing;
                  setEditing(null);
                  if (k) void remove(k.keyword);
                }}
                accessibilityRole="button"
                style={({ pressed }) => ({ minHeight: 48, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}
              >
                <T size={16} weight="700" style={{ color: c.danger }}>Remove this keyword</T>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
      <FlatList
        data={shown}
        keyExtractor={(h) => h.id}
        ListHeaderComponent={header}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item: h }) => {
          return (
            <Pressable
              onPress={() => router.push(`/telegram-alert/${h.id}` as never)}
              accessibilityRole="button"
              style={({ pressed }) => [styles.hit, { backgroundColor: c.card, borderColor: h.seen ? c.line : c.accent, opacity: pressed ? 0.75 : 1 }]}
            >
              <Row style={{ justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <T size={13} weight="700" numberOfLines={1} style={{ flex: 1 }}>{h.channelName}</T>
                <T size={12} sub>{shortDate(h.messageDate)} {timeLabel(h.messageDate)}</T>
              </Row>
              <Row style={{ flexWrap: 'wrap', gap: 6, marginTop: 8, alignItems: 'center' }}>
                {h.keywords.map((k) => (
                  <View key={k} style={[styles.tag, { backgroundColor: c.accentSoft }]}>
                    <T size={12} weight="700" style={{ color: c.accent }}>{k}</T>
                  </View>
                ))}
                <T size={12} sub>{FOUND_IN_LABEL[h.foundIn]}</T>
              </Row>
              <T size={14} style={{ marginTop: 8, lineHeight: 20 }} numberOfLines={3}>
                {snippetAround(h.messageText, h.keyword, 90)}
              </T>
              <T size={12} sub style={{ marginTop: 6 }}>Tap to read the whole post</T>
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
  kwRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderRadius: radius.md },
  status: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, borderWidth: 1 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 20, borderTopRightRadius: 20, borderTopWidth: 1, overflow: 'hidden', paddingBottom: 24 },
  serverBox: { borderWidth: 1, borderRadius: radius.md, padding: 12, gap: 4 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  hit: { borderRadius: radius.lg, borderWidth: 1, padding: 14 },
  tag: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999 },
});
