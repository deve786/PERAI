import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { BottomSheet } from '@/components/BottomSheet';
import { notificationsAllowed } from '@/reminders';
import { getTelegramAutoSyncInterval } from '@/settings';
import { applyBackgroundSync } from '@/sources/telegramBackground';
import { showSnackbar } from '@/snackbarStore';
import { relativeTime, FLEET_SHIPS, KNOWN_SHIPS, PORTS, shipKeyOf } from '@/sources/shipLogic';
import { loadShipData } from '@/sources/shipTracker';
import { describeWatch, opensLabel, ticketWatchStatus } from '@/sources/ticketLogic';
import {
  addTicketWatch,
  checkTicketWebsites,
  listTicketHits,
  listTicketWatches,
  markTicketHitsSeen,
  removeTicketWatch,
  scanTicketWatches,
  setTicketWatchEnabled,
  type TicketHit,
  type TicketWatch,
} from '@/sources/ticketWatch';
import { fromStr, prettyDate, toStr, todayStr } from '@/expense/dates';
import { FONTS, radius, useTheme } from '@/expense/theme';
import { Button, Card, Chip, Empty, Label, Row, Screen, Segmented, T, TopBar } from '@/expense/ui';

const stripPrefix = (name: string) => name.replace(/^(MV|MT|MSV|HSC|LCT)\s+/i, '');
const PLACES = Object.keys(PORTS);

interface ShipChoice {
  key: string | null;
  name: string | null;
}

/**
 * Ticket reminders: say which ship (and day, and places) you want tickets for, and the app tells you
 * when a Telegram post or a tracked website says they are released.
 */
export default function TicketAlertsScreen() {
  const { c } = useTheme();
  const router = useRouter();
  const [watches, setWatches] = useState<TicketWatch[]>([]);
  const [hits, setHits] = useState<TicketHit[]>([]);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [allowed, setAllowed] = useState(true);
  const [ships, setShips] = useState<ShipChoice[]>([]);
  const [opened, setOpened] = useState<TicketHit | null>(null);

  // The form
  const [form, setForm] = useState(false);
  const [ship, setShip] = useState<ShipChoice>({ key: null, name: null });
  const [pickingShip, setPickingShip] = useState(false);
  const [query, setQuery] = useState('');
  const [anyDay, setAnyDay] = useState(true);
  const [day, setDay] = useState(todayStr());
  const [pickingDay, setPickingDay] = useState(false);
  const [places, setPlaces] = useState<string[]>([]);

  const [checking, setChecking] = useState(false);

  /** Keeps the 15-minute background check in step with the reminders that are on. */
  const syncBackground = useCallback(async () => {
    try {
      await applyBackgroundSync(await getTelegramAutoSyncInterval());
    } catch {
      // Not every install can run background checks.
    }
  }, []);

  const checkNow = async () => {
    setChecking(true);
    try {
      await scanTicketWatches({ notify: true });
      await checkTicketWebsites({ force: true });
      await load();
    } finally {
      setChecking(false);
    }
  };

  const load = useCallback(async () => {
    setWatches(await listTicketWatches());
    setHits(await listTicketHits());
    setAllowed(await notificationsAllowed(false));
  }, []);

  useFocusEffect(useCallback(() => {
    load().then(() => markTicketHitsSeen()).catch(() => {});
    // Ships the channels have named, plus the known fleet, so the list is never empty.
    loadShipData()
      .then((d) => {
        const map = new Map<string, string>();
        for (const n of [...KNOWN_SHIPS, ...FLEET_SHIPS]) map.set(shipKeyOf(stripPrefix(n)), n);
        for (const e of d.events) if (!map.has(e.shipKey)) map.set(e.shipKey, e.shipName);
        setShips([...map].map(([key, name]) => ({ key, name })).sort((a, b) => (a.name ?? '').localeCompare(b.name ?? '')));
      })
      .catch(() => {});
  }, [load]));

  const openForm = () => {
    setShip({ key: null, name: null });
    setAnyDay(true);
    setDay(todayStr());
    setPlaces([]);
    setForm(true);
  };

  const save = async () => {
    setForm(false);
    // A reminder that can never ring is no use: ask for permission now.
    setAllowed(await notificationsAllowed(true));
    await addTicketWatch({ shipKey: ship.key, shipName: ship.name, travelDate: anyDay ? null : day, places });
    await load();
    void syncBackground();
    showSnackbar({ message: 'Reminder set. You will be told when tickets are released.' });
  };

  const remove = (w: TicketWatch) => {
    setHidden((h) => new Set(h).add(w.id));
    showSnackbar({
      message: 'Reminder removed',
      actionLabel: 'Undo',
      onAction: () => setHidden((h) => { const n = new Set(h); n.delete(w.id); return n; }),
      onCommit: async () => {
        await removeTicketWatch(w.id);
        void syncBackground();
        setHidden((h) => { const n = new Set(h); n.delete(w.id); return n; });
        await load();
      },
    });
  };

  const toggle = async (w: TicketWatch, on: boolean) => {
    await setTicketWatchEnabled(w.id, on);
    if (on) await scanTicketWatches({ notify: false }).catch(() => undefined);
    await load();
    void syncBackground();
  };

  const visible = watches.filter((w) => !hidden.has(w.id));
  const matching = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ships.filter((s) => !q || (s.name ?? '').toLowerCase().includes(q));
  }, [ships, query]);
  const typed = query.trim();
  const now = new Date();
  const t = todayStr();

  return (
    <Screen>
      <TopBar
        title="Ticket reminders"
        subtitle="Telegram and websites, checked about every 15 minutes"
        onBack={() => router.back()}
        right={
          <Pressable
            onPress={checkNow}
            disabled={checking}
            accessibilityRole="button"
            accessibilityLabel="Check now"
            style={[styles.roundBtn, { backgroundColor: c.well }]}
          >
            {checking ? <ActivityIndicator size="small" color={c.sub} /> : <Ionicons name="refresh" size={18} color={c.text} />}
          </Pressable>
        }
      />
      <ScrollView contentContainerStyle={styles.body}>
        {!allowed ? (
          <View style={[styles.note, { backgroundColor: c.well }]}>
            <Ionicons name="notifications-off-outline" size={18} color={c.danger} />
            <T size={13} sub style={{ flex: 1, lineHeight: 18 }}>
              Notifications are off for this app, so a release will only be listed here. Turn them on in your phone's settings to be told straight away.
            </T>
          </View>
        ) : null}

        <Button title="New reminder" icon="add" onPress={openForm} />
        <T size={12} sub style={{ lineHeight: 17, marginTop: -4 }}>
          Checked about every 15 minutes, even with the app closed. Android decides the exact moments, and a phone in battery
          saver may check less often.
        </T>

        {visible.length === 0 ? (
          <Empty
            icon="ticket-outline"
            title="No reminders yet"
            hint="Pick a ship and, if you like, a day and places. When a Telegram channel or a website you track says tickets are released, you get a notification."
          />
        ) : (
          <View style={{ gap: 10 }}>
            {visible.map((w) => {
              const ended = ticketWatchStatus(w, t) === 'ended';
              return (
                <Card key={w.id} style={{ gap: 8 }}>
                  <Row style={{ gap: 10 }}>
                    <View style={[styles.icon, { backgroundColor: c.accentSoft }]}>
                      <Ionicons name="ticket" size={20} color={c.accent} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <T size={16} weight="700" numberOfLines={1}>{w.shipName ?? 'Any ship'}</T>
                      <T size={13} sub numberOfLines={2}>
                        {describeWatch({ shipName: null, travelDate: w.travelDate, places: w.places }, prettyDate).replace(/^Any ship · /, '')}
                      </T>
                    </View>
                    {ended ? (
                      <T size={12} faint>Ended</T>
                    ) : (
                      <Switch
                        value={w.enabled}
                        onValueChange={(on) => toggle(w, on)}
                        accessibilityLabel={`Remind me about ${w.shipName ?? 'any ship'}`}
                      />
                    )}
                    <Pressable onPress={() => remove(w)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Remove reminder">
                      <Ionicons name="trash-outline" size={20} color={c.sub} />
                    </Pressable>
                  </Row>
                </Card>
              );
            })}
          </View>
        )}

        {hits.length > 0 ? (
          <>
            <T size={13} weight="700" sub style={styles.heading}>Release notices found</T>
            <View style={{ gap: 10 }}>
              {hits.map((h) => {
                const w = watches.find((x) => x.id === h.watchId);
                return (
                  <Pressable key={h.id} onPress={() => setOpened(h)} accessibilityRole="button">
                    <Card style={{ gap: 6 }}>
                      <Row style={{ gap: 8 }}>
                        <Ionicons name={h.source === 'telegram' ? 'paper-plane' : 'globe-outline'} size={14} color={c.accent} />
                        <T size={12} sub numberOfLines={1} style={{ flex: 1 }}>
                          {h.source === 'telegram' ? 'Telegram' : 'Website'} · {h.title} · {relativeTime(h.postedAt, now)}
                        </T>
                        {!h.seen ? <View style={[styles.dot, { backgroundColor: c.accent }]} /> : null}
                      </Row>
                      {h.opensAt ? (
                        <T size={13} weight="700" style={{ color: c.accent }}>Booking opens {opensLabel(new Date(h.opensAt))}</T>
                      ) : null}
                      <T size={15} weight="600" numberOfLines={3}>{h.snippet}</T>
                      <T size={12} faint numberOfLines={1}>
                        For {w?.shipName ?? 'any ship'}{h.dateStated ? '' : ' · no date given'}
                      </T>
                    </Card>
                  </Pressable>
                );
              })}
            </View>
          </>
        ) : null}
      </ScrollView>

      {/* New reminder */}
      <BottomSheet visible={form && !pickingShip} onClose={() => setForm(false)} title="New reminder">
        <View style={{ gap: 16, paddingBottom: 8 }}>
          <View>
            <Label>Ship</Label>
            <Pressable onPress={() => setPickingShip(true)} accessibilityRole="button" style={[styles.field, { borderColor: c.border, backgroundColor: c.card }]}>
              <Ionicons name="boat-outline" size={18} color={c.sub} />
              <T size={15} style={{ flex: 1 }}>{ship.name ?? 'Any ship'}</T>
              <Ionicons name="chevron-down" size={18} color={c.sub} />
            </Pressable>
          </View>

          <View>
            <Label>Day of travel (optional)</Label>
            <Segmented
              options={[{ key: 'any', label: 'Any day' }, { key: 'day', label: 'A day' }]}
              value={anyDay ? 'any' : 'day'}
              onChange={(k) => setAnyDay(k === 'any')}
            />
            {!anyDay ? (
              <View style={{ marginTop: 10 }}>
                <Chip label={prettyDate(day)} icon="calendar-outline" active={pickingDay} onPress={() => setPickingDay(!pickingDay)} />
                {pickingDay ? (
                  <DateTimePicker
                    value={fromStr(day)}
                    mode="date"
                    minimumDate={new Date()}
                    display={Platform.OS === 'ios' ? 'inline' : 'default'}
                    onChange={(event, d) => {
                      if (Platform.OS !== 'ios') setPickingDay(false);
                      if (d && event.type !== 'dismissed') setDay(toStr(d));
                    }}
                  />
                ) : null}
              </View>
            ) : null}
          </View>

          <View>
            <Label>Places (optional)</Label>
            <T size={12} sub style={{ marginBottom: 8 }}>A notice naming any one of them counts.</T>
            <Row style={{ flexWrap: 'wrap' }}>
              {PLACES.map((p) => (
                <Chip
                  key={p}
                  label={p}
                  active={places.includes(p)}
                  onPress={() => setPlaces((cur) => (cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p]))}
                />
              ))}
            </Row>
          </View>

          <Button title="Remind me" onPress={save} />
        </View>
      </BottomSheet>

      {/* Ship picker */}
      <BottomSheet visible={pickingShip} onClose={() => { setPickingShip(false); setQuery(''); }} title="Choose a ship">
        <View style={[styles.search, { backgroundColor: c.well }]}>
          <Ionicons name="search" size={16} color={c.sub} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search, or type a name"
            placeholderTextColor={c.faint}
            style={[styles.searchInput, { color: c.text }]}
            autoCorrect={false}
          />
        </View>
        <Pressable onPress={() => { setShip({ key: null, name: null }); setPickingShip(false); setQuery(''); }} accessibilityRole="button" style={styles.option}>
          <T size={15} weight="600">Any ship</T>
        </Pressable>
        {typed && !matching.some((s) => (s.name ?? '').toLowerCase() === typed.toLowerCase()) ? (
          <Pressable
            onPress={() => { setShip({ key: shipKeyOf(stripPrefix(typed)), name: typed }); setPickingShip(false); setQuery(''); }}
            accessibilityRole="button"
            style={styles.option}
          >
            <T size={15} weight="600" style={{ color: c.accent }}>Use “{typed}”</T>
          </Pressable>
        ) : null}
        {matching.map((s) => (
          <Pressable
            key={s.key}
            onPress={() => { setShip(s); setPickingShip(false); setQuery(''); }}
            accessibilityRole="button"
            style={({ pressed }) => [styles.option, pressed && { backgroundColor: c.well }]}
          >
            <T size={15}>{s.name}</T>
          </Pressable>
        ))}
      </BottomSheet>

      {/* One notice, in full */}
      <BottomSheet visible={!!opened} onClose={() => setOpened(null)} title={opened?.source === 'telegram' ? 'From Telegram' : 'From a website'}>
        {opened ? (
          <View style={{ gap: 10, paddingBottom: 8 }}>
            <T size={13} sub>{opened.title} · {relativeTime(opened.postedAt, now)}</T>
            <View style={[styles.quote, { borderLeftColor: c.accent, backgroundColor: c.well }]}>
              <T size={15} weight="600" style={{ lineHeight: 21 }}>{opened.snippet}</T>
            </View>
            {opened.body.trim() !== opened.snippet.trim() ? (
              <T size={14} sub style={{ lineHeight: 20 }}>{opened.body.replace(/\*+/g, '').replace(/\n{3,}/g, '\n\n').trim()}</T>
            ) : null}
          </View>
        ) : null}
      </BottomSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { padding: 16, paddingBottom: 48, gap: 14 },
  note: { flexDirection: 'row', gap: 10, padding: 12, borderRadius: radius.md, alignItems: 'flex-start' },
  roundBtn: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  icon: { width: 42, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  heading: { marginTop: 8, marginLeft: 4, letterSpacing: 0.4, textTransform: 'uppercase' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  field: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingHorizontal: 14, borderRadius: radius.md, borderWidth: 1 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderRadius: radius.md, marginBottom: 8 },
  searchInput: { flex: 1, paddingVertical: 10, fontSize: 15, fontFamily: FONTS.sans },
  option: { paddingVertical: 13, paddingHorizontal: 10, borderRadius: radius.md },
  quote: { borderLeftWidth: 3, padding: 12, borderRadius: 8 },
});
