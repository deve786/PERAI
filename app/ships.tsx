import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Pressable, RefreshControl, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Svg, { Circle, Line } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { BottomSheet, SheetAction } from '@/components/BottomSheet';
import { showSnackbar } from '@/snackbarStore';
import { getSetting, setSetting } from '@/db/queries';
import { dayLabel, shortDate, timeLabel } from '@/format';
import { FONTS, radius, useTheme } from '@/expense/theme';
import { Empty, Screen, T, TopBar } from '@/expense/ui';
import { checkAndSyncTelegram } from '@/sources/telegramAutoSync';
import { hideShip, loadShipData, loadShipPost, mergeShip, processNewShipPosts, removeShipOverride, SHIP_LOOKBACK_DAYS, type ShipData, type ShipPost } from '@/sources/shipTracker';
import { relativeTime, SHIP_CATEGORIES, shipCategory, shipStatus, statusLine, summariseShips, type ShipEvent, type ShipState, type ShipSummary } from '@/sources/shipLogic';

const LAST_SHIP_KEY = 'ship_tracker_last';

const KIND_LABEL: Record<ShipEvent['kind'], { past: string; future: string; icon: keyof typeof Ionicons.glyphMap }> = {
  departed: { past: 'Left', future: 'Leaves', icon: 'arrow-up-circle' },
  etd: { past: 'Was due to leave', future: 'Due to leave', icon: 'time' },
  arrived: { past: 'Reached', future: 'Reaches', icon: 'flag' },
  eta: { past: 'Was due at', future: 'Due at', icon: 'navigate-circle' },
  at: { past: 'At', future: 'At', icon: 'location' },
};

const STATE_BADGE: Record<ShipState, { label: string; icon: keyof typeof Ionicons.glyphMap }> = {
  'at-sea': { label: 'At sea', icon: 'boat' },
  'in-port': { label: 'In port', icon: 'location' },
  expected: { label: 'Coming up', icon: 'time' },
  'no-recent': { label: 'No recent news', icon: 'cloud-offline' },
};

const when = (e: ShipEvent) => e.at ?? e.postedAt;
const fullTime = (iso: string, timeKnown = true) =>
  timeKnown ? `${dayLabel(iso)} · ${timeLabel(iso)}` : dayLabel(iso);

export default function ShipsScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const [data, setData] = useState<ShipData | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [query, setQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [source, setSource] = useState<{ event: ShipEvent; post: ShipPost | undefined } | null>(null);

  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [updating, setUpdating] = useState(false);
  const [menu, setMenu] = useState(false);
  const [joining, setJoining] = useState(false);
  const [corrections, setCorrections] = useState(false);
  const loadLast = useCallback(async () => {
    const last = await getSetting(LAST_SHIP_KEY);
    setSelected((cur) => cur ?? last ?? null);
  }, []);

  /** Shows what is saved at once, then reads any posts that came in since and shows those too. */
  const load = useCallback(async () => {
    await loadLast();
    const saved = await loadShipData();
    setData(saved);
    setNow(new Date());
    setUpdating(true);
    try {
      const r = await processNewShipPosts({ onProgress: (done, total) => setProgress({ done, total }) });
      if (r.changed || r.processed > 0) {
        setData(await loadShipData());
        setNow(new Date());
      }
    } finally {
      setProgress(null);
      setUpdating(false);
    }
  }, [loadLast]);

  const reload = useCallback(async () => {
    setData(await loadShipData());
    setNow(new Date());
  }, []);

  // One read at a time: coming back to the page while it is still reading does not start another.
  const busy = useRef(false);
  useFocusEffect(useCallback(() => {
    if (busy.current) return;
    busy.current = true;
    load()
      .catch(() => { setProgress(null); setData((d) => d ?? { events: [], postCount: 0, overrides: [] }); })
      .finally(() => { busy.current = false; });
  }, [load]));

  // The countdowns and the boat's place on its route move with the clock.
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await checkAndSyncTelegram(true).catch(() => 0);
      if (!busy.current) {
        busy.current = true;
        await load().finally(() => { busy.current = false; });
      }
    } finally {
      setRefreshing(false);
    }
  }, [load]);

  const ships = useMemo(() => (data ? summariseShips(data.events, now) : []), [data, now]);
  const ship = ships.find((s) => s.key === selected) ?? ships[0] ?? null;
  const events = useMemo(
    () => (data && ship ? data.events.filter((e) => e.shipKey === ship.key).sort((a, b) => when(b).localeCompare(when(a))) : []),
    [data, ship]
  );
  const status = useMemo(() => (ship ? shipStatus(events, now) : null), [ship, events, now]);

  const openSource = (event: ShipEvent) => {
    setSource({ event, post: undefined });
    loadShipPost(event.messageId).then((post) => setSource((cur) => (cur && cur.event === event ? { event, post: post ?? undefined } : cur)));
  };

  const choose = (key: string) => {
    setSelected(key);
    setPicking(false);
    setQuery('');
    setSetting(LAST_SHIP_KEY, key).catch(() => {});
  };

  /** Counts this ship's reports as another ship's. Applied now; Undo takes it back. */
  const joinInto = async (target: ShipSummary) => {
    if (!ship || target.key === ship.key) return;
    const from = ship;
    setJoining(false);
    setPicking(false);
    setQuery('');
    await mergeShip(from.key, from.name, target.key, target.name);
    setSelected(target.key);
    setSetting(LAST_SHIP_KEY, target.key).catch(() => {});
    await reload();
    showSnackbar({
      message: `${from.name} is now counted as ${target.name}`,
      actionLabel: 'Undo',
      onAction: () => {
        removeShipOverride(from.key).then(() => { setSelected(from.key); return reload(); }).catch(() => {});
      },
    });
  };

  /** Hides a name that is not a ship. Applied now; Undo brings it back. */
  const hideThis = async () => {
    if (!ship) return;
    const gone = ship;
    setMenu(false);
    await hideShip(gone.key, gone.name);
    await reload();
    showSnackbar({
      message: `${gone.name} hidden`,
      actionLabel: 'Undo',
      onAction: () => {
        removeShipOverride(gone.key).then(() => { setSelected(gone.key); return reload(); }).catch(() => {});
      },
    });
  };

  const undoCorrection = async (key: string) => {
    await removeShipOverride(key);
    await reload();
  };

  const [showRare, setShowRare] = useState(false);
  // Ships that keep turning up first; one seen in a single post more than 3 days ago waits behind "Show more".
  const regular = (s: ShipSummary) =>
    s.reports >= 2 || (s.status.lastReport != null && now.getTime() - Date.parse(s.status.lastReport) < 3 * 864e5) || s.key === ship?.key;
  const q = query.trim().toLowerCase();
  const matching = ships.filter((s) => (!q || s.name.toLowerCase().includes(q)) && !(joining && s.key === ship?.key));
  const main = q || joining ? matching : matching.filter(regular);
  const rare = q || joining ? [] : matching.filter((s) => !regular(s));
  const filtered = showRare ? [...main, ...rare] : main;
  const regularCount = ships.filter(regular).length;

  return (
    <Screen>
      <TopBar
        title="Ship tracker"
        subtitle={
          !data
            ? 'Opening…'
            : progress && progress.total > 0
              ? `Reading new posts… ${Math.min(100, Math.round((progress.done / progress.total) * 100))}%`
              : `From ${data.postCount} Telegram posts · last ${SHIP_LOOKBACK_DAYS} days`
        }
        onBack={() => router.back()}
        right={
          <View style={{ flexDirection: 'row', gap: 8 }}>
          {ship ? (
            <Pressable
              onPress={() => setMenu(true)}
              accessibilityRole="button"
              accessibilityLabel="Fix this ship"
              style={[styles.roundBtn, { backgroundColor: c.well }]}
            >
              <Ionicons name="ellipsis-horizontal" size={18} color={c.text} />
            </Pressable>
          ) : null}
          <Pressable
            onPress={refresh}
            disabled={refreshing || updating}
            accessibilityRole="button"
            accessibilityLabel="Get new posts"
            style={[styles.roundBtn, { backgroundColor: c.well }]}
          >
            {refreshing || updating ? <ActivityIndicator size="small" color={c.sub} /> : <Ionicons name="refresh" size={18} color={c.text} />}
          </Pressable>
          </View>
        }
      />
      {!data ? (
        <View style={styles.center}>
          <ActivityIndicator color={c.accent} />
          <T size={13} sub style={{ marginTop: 10 }}>Opening…</T>
        </View>
      ) : ships.length === 0 && updating ? (
        <View style={styles.center}>
          <ActivityIndicator color={c.accent} />
          <T size={13} sub style={{ marginTop: 10 }} tabular>
            {progress && progress.total > 0
              ? `Reading posts… ${Math.min(100, Math.round((progress.done / progress.total) * 100))}%`
              : 'Reading posts…'}
          </T>
        </View>
      ) : ships.length === 0 ? (
        <ScrollView refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
          <Empty
            icon="boat-outline"
            title="No ship movements yet"
            hint={
              data.postCount === 0
                ? 'Connect a Telegram channel that posts ship departures and arrivals, and they will show up here.'
                : `None of the ${data.postCount} recent posts said when a ship left or is due. Pull down to get new posts.`
            }
            action={data.postCount === 0 ? { label: 'Open data sources', onPress: () => router.push('/data-sources' as any) } : undefined}
          />
        </ScrollView>
      ) : (
        <ScrollView
          contentContainerStyle={styles.body}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
        >
          {/* The dropdown */}
          <Pressable
            onPress={() => setPicking(true)}
            accessibilityRole="button"
            accessibilityLabel={`Ship: ${ship?.name}. Change ship`}
            style={({ pressed }) => [styles.picker, { backgroundColor: c.card, borderColor: c.line, opacity: pressed ? 0.85 : 1 }]}
          >
            <View style={[styles.pickerIcon, { backgroundColor: c.accentSoft }]}>
              <Ionicons name="boat" size={20} color={c.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <T size={12} sub>Ship</T>
              <T size={17} weight="700" numberOfLines={1}>{ship?.name}</T>
            </View>
            <View style={[styles.countPill, { backgroundColor: c.well }]}>
              <T size={12} sub tabular>{regularCount} {regularCount === 1 ? 'ship' : 'ships'}</T>
            </View>
            <Ionicons name="chevron-down" size={20} color={c.sub} />
          </Pressable>

          {ship && status ? <Hero ship={ship} status={status} now={now} /> : null}
          {ship && ship.reports === 1 ? (
            <View style={[styles.note, { backgroundColor: c.well }]}>
              <Ionicons name="help-circle-outline" size={16} color={c.sub} />
              <T size={12} sub style={{ flex: 1, lineHeight: 17 }}>
                Seen in one post only, so the name may be a misspelling or not a ship. Use the ⋯ button to join it to
                another ship or hide it.
              </T>
            </View>
          ) : null}
          {status?.next ? <NextCard event={status.next} now={now} /> : null}

          <T size={13} weight="700" sub style={styles.heading}>Voyage log</T>
          <View style={[styles.timeline, { backgroundColor: c.card, borderColor: c.line }]}>
            {events.map((e, i) => (
              <TimelineRow
                key={`${e.messageId}-${e.kind}-${e.port}-${i}`}
                event={e}
                now={now}
                first={i === 0}
                last={i === events.length - 1}
                onPress={() => openSource(e)}
              />
            ))}
          </View>

          <View style={[styles.note, { backgroundColor: c.well }]}>
            <Ionicons name="information-circle-outline" size={16} color={c.sub} />
            <T size={12} sub style={{ flex: 1, lineHeight: 17 }}>
              Read from what your Telegram channels posted. Times are the ones the posts give; "probably at" means a
              due time has passed but no post has said it arrived. Tap any stop to see the post.
            </T>
          </View>
        </ScrollView>
      )}

      <BottomSheet visible={picking} onClose={() => { setPicking(false); setJoining(false); setQuery(''); setShowRare(false); }} title={joining ? `${ship?.name} is the same ship as…` : 'Choose a ship'}>
        <View style={[styles.search, { backgroundColor: c.well }]}>
          <Ionicons name="search" size={16} color={c.sub} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search ships"
            placeholderTextColor={c.faint}
            style={[styles.searchInput, { color: c.text }]}
            autoCorrect={false}
          />
        </View>
        {SHIP_CATEGORIES.map((cat) => {
          const group = filtered.filter((s) => shipCategory(s.name) === cat.key);
          if (group.length === 0) return null;
          return (
            <View key={cat.key}>
              <View style={styles.groupHead}>
                <T size={12} weight="700" sub style={{ letterSpacing: 0.5, textTransform: 'uppercase' }}>{cat.label}</T>
                <T size={11} faint>{cat.hint}</T>
                <View style={[styles.groupCount, { backgroundColor: c.well }]}>
                  <T size={11} sub tabular>{group.length}</T>
                </View>
              </View>
              {group.map((s) => (
                <ShipOption key={s.key} ship={s} active={!joining && s.key === ship?.key} onPress={() => (joining ? joinInto(s) : choose(s.key))} now={now} />
              ))}
            </View>
          );
        })}
        {filtered.length === 0 ? <T sub style={{ textAlign: 'center', paddingVertical: 20 }}>No ship by that name</T> : null}
        {!joining && data && data.overrides.length > 0 ? (
          <Pressable onPress={() => { setPicking(false); setCorrections(true); }} accessibilityRole="button" style={styles.more}>
            <T size={14} weight="600" style={{ color: c.sub }}>
              Your corrections ({data.overrides.length})
            </T>
          </Pressable>
        ) : null}
        {rare.length > 0 && !showRare ? (
          <Pressable onPress={() => setShowRare(true)} accessibilityRole="button" style={styles.more}>
            <T size={14} weight="600" style={{ color: c.accent }}>
              Show {rare.length} more seen only once
            </T>
          </Pressable>
        ) : null}
      </BottomSheet>

      <BottomSheet visible={menu} onClose={() => setMenu(false)} title={ship?.name ?? 'Ship'}>
        <SheetAction
          label="Same ship as another…"
          hint="This name is a spelling of a ship in the list"
          icon={<Ionicons name="git-merge-outline" size={20} color={c.text} />}
          onPress={() => { setMenu(false); setJoining(true); setPicking(true); }}
        />
        <SheetAction
          label="Not a ship — hide it"
          hint="Leave it out of the list from now on"
          destructive
          icon={<Ionicons name="eye-off-outline" size={20} color={c.danger} />}
          onPress={hideThis}
        />
      </BottomSheet>

      <BottomSheet visible={corrections} onClose={() => setCorrections(false)} title="Your corrections">
        {data && data.overrides.length > 0 ? (
          data.overrides.map((o) => (
            <SheetAction
              key={o.key}
              label={o.kind === 'hide' ? `${o.name ?? o.key} — hidden` : `${o.name ?? o.key} → ${o.targetName ?? o.target}`}
              hint="Tap to undo"
              icon={<Ionicons name={o.kind === 'hide' ? 'eye-off-outline' : 'git-merge-outline'} size={20} color={c.sub} />}
              onPress={() => undoCorrection(o.key)}
            />
          ))
        ) : (
          <T sub style={{ textAlign: 'center', paddingVertical: 20 }}>Nothing corrected</T>
        )}
      </BottomSheet>

      <BottomSheet visible={!!source} onClose={() => setSource(null)} title="From the post">
        {source ? (
          <View style={{ gap: 10, paddingBottom: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="paper-plane" size={14} color={c.accent} />
              <T size={13} sub>{source.event.channel} · posted {fullTime(source.event.postedAt)}</T>
            </View>
            <View style={[styles.quote, { borderLeftColor: c.accent, backgroundColor: c.well }]}>
              <T size={14} style={{ lineHeight: 20 }}>{source.event.snippet}</T>
            </View>
            {source.post && source.post.text.trim() !== source.event.snippet.trim() ? (
              <>
                <T size={12} weight="700" sub>Whole post</T>
                <T size={14} sub style={{ lineHeight: 20 }}>{tidyPost(source.post.text)}</T>
              </>
            ) : null}
          </View>
        ) : null}
      </BottomSheet>
    </Screen>
  );
}

function tidyPost(text: string): string {
  return text
    .replace(/\[(?:Extracted Poster\/Image Text|Extracted Document[^\]]*)\]:?/gi, '\n')
    .replace(/\[(?:Photo|Document)[^\]]*\]/gi, '')
    .replace(/\*+/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** The big card: where the ship is now, drawn as a route when it is at sea. */
function Hero({ ship, status, now }: { ship: ShipSummary; status: ReturnType<typeof shipStatus>; now: Date }) {
  const { c } = useTheme();
  const badge = STATE_BADGE[status.state];
  const onInk = c.inkText;
  return (
    <View style={[styles.hero, { backgroundColor: c.solid }]}>
      {/* Soft rings behind, like ripples on water */}
      <Svg width="100%" height="100%" style={StyleSheet.absoluteFill} pointerEvents="none">
        <Circle cx="92%" cy="8%" r="90" fill={onInk} opacity={0.06} />
        <Circle cx="92%" cy="8%" r="54" fill={onInk} opacity={0.07} />
      </Svg>
      <View style={styles.heroTop}>
        <View style={[styles.badge, { backgroundColor: 'rgba(255,255,255,0.16)' }]}>
          <Ionicons name={badge.icon} size={13} color={onInk} />
          <T size={12} weight="700" style={{ color: onInk, letterSpacing: 0.4 }}>{badge.label.toUpperCase()}</T>
        </View>
        {status.lastReport ? (
          <T size={12} style={{ color: onInk, opacity: 0.75 }}>Last news {relativeTime(status.lastReport, now)}</T>
        ) : null}
      </View>

      <T size={24} weight="700" style={{ color: onInk, marginTop: 14 }} numberOfLines={2}>
        {status.state === 'at-sea' && status.to ? `${status.port} → ${status.to}` : statusLine(status)}
      </T>

      {status.state === 'at-sea' ? (
        <Route
          from={status.port ?? '—'}
          to={status.to ?? '?'}
          fromTime={status.since}
          toTime={status.eta}
          progress={status.progress}
        />
      ) : status.state === 'in-port' ? (
        <View style={styles.portBlock}>
          <View style={[styles.portIcon, { backgroundColor: 'rgba(255,255,255,0.16)' }]}>
            <Ionicons name={status.assumed ? 'time-outline' : 'flag'} size={20} color={onInk} />
          </View>
          <View style={{ flex: 1 }}>
            <T size={12} style={{ color: onInk, opacity: 0.75 }}>{status.assumed ? 'Was due to arrive' : 'Arrived'}</T>
            <T size={16} weight="700" style={{ color: onInk }}>{status.since ? fullTime(status.since) : 'Time not given'}</T>
          </View>
        </View>
      ) : status.state === 'expected' && status.next?.at ? (
        <T size={14} style={{ color: onInk, opacity: 0.85, marginTop: 8 }}>
          {KIND_LABEL[status.next.kind].future} {status.next.port} {fullTime(status.next.at, status.next.timeKnown)}
        </T>
      ) : (
        <T size={14} style={{ color: onInk, opacity: 0.85, marginTop: 8 }}>
          No post in the last {SHIP_LOOKBACK_DAYS} days said where {ship.name} is.
        </T>
      )}

      {status.state === 'at-sea' && status.eta ? (
        <View style={[styles.heroFoot, { borderTopColor: 'rgba(255,255,255,0.18)' }]}>
          <Ionicons name="hourglass-outline" size={15} color={onInk} />
          <T size={14} weight="600" style={{ color: onInk }}>
            Arrives {relativeTime(status.eta, now)}
          </T>
          {status.progress !== null ? (
            <T size={13} tabular style={{ color: onInk, opacity: 0.75, marginLeft: 'auto' }}>
              {Math.round(status.progress * 100)}% of the way
            </T>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** From ●━━━━ ⛴ ┄┄┄┄ ○ To, with the boat where the clock says it should be. */
function Route({ from, to, fromTime, toTime, progress }: {
  from: string; to: string; fromTime: string | null; toTime: string | null; progress: number | null;
}) {
  const { c } = useTheme();
  const onInk = c.inkText;
  const [width, setWidth] = useState(0);
  const p = progress ?? 0.5;
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(anim, { toValue: p, duration: 900, useNativeDriver: false }).start();
  }, [p, anim]);
  const pad = 10;
  const x = pad + (width - pad * 2) * p;
  const boatLeft = anim.interpolate({ inputRange: [0, 1], outputRange: [pad - 15, Math.max(pad - 15, width - pad - 15)] });
  return (
    <View style={{ marginTop: 18 }}>
      <View style={{ height: 34 }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {width > 0 ? (
          <>
            <Svg width={width} height={34} style={StyleSheet.absoluteFill}>
              <Line x1={pad} y1={17} x2={width - pad} y2={17} stroke={onInk} strokeOpacity={0.35} strokeWidth={2} strokeDasharray="4 6" />
              <Line x1={pad} y1={17} x2={x} y2={17} stroke={onInk} strokeWidth={3} strokeLinecap="round" />
              <Circle cx={pad} cy={17} r={6} fill={onInk} />
              <Circle cx={width - pad} cy={17} r={6} fill="none" stroke={onInk} strokeWidth={2} />
            </Svg>
            <Animated.View style={[styles.boat, { left: boatLeft, backgroundColor: onInk }]}>
              <Ionicons name="boat" size={16} color={c.solid} />
            </Animated.View>
          </>
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
        <View style={{ maxWidth: '48%' }}>
          <T size={16} weight="700" style={{ color: onInk }}>{from}</T>
          <T size={12} style={{ color: onInk, opacity: 0.75 }}>{fromTime ? `Left ${fullTime(fromTime)}` : 'Left'}</T>
        </View>
        <View style={{ maxWidth: '48%', alignItems: 'flex-end' }}>
          <T size={16} weight="700" style={{ color: onInk }}>{to}</T>
          <T size={12} style={{ color: onInk, opacity: 0.75, textAlign: 'right' }}>{toTime ? `Due ${fullTime(toTime)}` : 'No arrival time yet'}</T>
        </View>
      </View>
    </View>
  );
}

function NextCard({ event, now }: { event: ShipEvent; now: Date }) {
  const { c } = useTheme();
  const at = event.at ?? event.postedAt;
  return (
    <View style={[styles.next, { backgroundColor: c.card, borderColor: c.line }]}>
      <View style={[styles.nextIcon, { backgroundColor: c.accentSoft }]}>
        <Ionicons name={KIND_LABEL[event.kind].icon} size={22} color={c.accent} />
      </View>
      <View style={{ flex: 1 }}>
        <T size={12} weight="700" sub style={{ letterSpacing: 0.4 }}>NEXT</T>
        <T size={17} weight="700">
          {KIND_LABEL[event.kind].future} {event.port}{event.toPort ? ` for ${event.toPort}` : ''}
        </T>
        <T size={13} sub tabular>{fullTime(at, event.timeKnown)}</T>
      </View>
      <View style={[styles.countdown, { backgroundColor: c.accent }]}>
        <T size={13} weight="700" tabular style={{ color: c.inkText }}>{relativeTime(at, now)}</T>
      </View>
    </View>
  );
}

function TimelineRow({ event, now, first, last, onPress }: {
  event: ShipEvent; now: Date; first: boolean; last: boolean; onPress: () => void;
}) {
  const { c } = useTheme();
  const at = when(event);
  const future = Date.parse(at) > now.getTime();
  const label = KIND_LABEL[event.kind];
  const dot = future ? c.card : event.kind === 'arrived' || event.kind === 'departed' ? c.accent : c.sub;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${future ? label.future : label.past} ${event.port}, ${fullTime(at, event.timeKnown)}. Show the post`}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: c.well }]}
    >
      <View style={styles.timeCol}>
        <T size={13} weight="600" tabular style={{ color: future ? c.accent : c.text }}>
          {event.timeKnown ? timeLabel(at) : '—'}
        </T>
        <T size={11} faint tabular>{shortDate(at)}</T>
      </View>
      <View style={styles.rail}>
        <View style={[styles.railLine, { backgroundColor: first ? 'transparent' : c.line }]} />
        <View style={[styles.dot, { backgroundColor: dot, borderColor: future ? c.accent : dot }]} />
        <View style={[styles.railLine, { backgroundColor: last ? 'transparent' : c.line }]} />
      </View>
      <View style={styles.rowBody}>
        <T size={15} weight="600" numberOfLines={1}>
          {future ? label.future : label.past} {event.port}
        </T>
        {event.toPort ? <T size={13} sub numberOfLines={1}>Bound for {event.toPort}</T> : null}
        <T size={12} faint numberOfLines={1}>
          {event.channel} · {relativeTime(event.postedAt, now)}{future ? ' · upcoming' : ''}
        </T>
      </View>
      <Ionicons name="chevron-forward" size={16} color={c.faint} style={{ alignSelf: 'center' }} />
    </Pressable>
  );
}

function ShipOption({ ship, active, onPress, now }: { ship: ShipSummary; active: boolean; onPress: () => void; now: Date }) {
  const { c } = useTheme();
  const tone = ship.status.state === 'at-sea' ? c.accent : ship.status.state === 'no-recent' ? c.faint : c.sub;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      style={({ pressed }) => [
        styles.option,
        { backgroundColor: active ? c.accentSoft : pressed ? c.well : 'transparent' },
      ]}
    >
      <View style={[styles.optionIcon, { backgroundColor: c.well }]}>
        <Ionicons name={STATE_BADGE[ship.status.state].icon} size={16} color={tone} />
      </View>
      <View style={{ flex: 1 }}>
        <T size={15} weight="600" numberOfLines={1}>{ship.name}</T>
        <T size={12} sub numberOfLines={1}>
          {statusLine(ship.status)}{ship.status.lastReport ? ` · ${relativeTime(ship.status.lastReport, now)}` : ''}
        </T>
      </View>
      {active ? <Ionicons name="checkmark-circle" size={20} color={c.accent} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  body: { padding: 16, paddingBottom: 48, gap: 14 },
  roundBtn: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  picker: {
    flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, paddingRight: 14,
    borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth,
  },
  pickerIcon: { width: 42, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  countPill: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: radius.pill },
  hero: { borderRadius: 22, padding: 18, overflow: 'hidden' },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.pill },
  portBlock: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 16 },
  portIcon: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  heroFoot: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 16, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
  boat: {
    position: 'absolute', top: 2, width: 30, height: 30, borderRadius: 15,
    alignItems: 'center', justifyContent: 'center',
  },
  next: {
    flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14,
    borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth,
  },
  nextIcon: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  countdown: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.pill },
  heading: { marginTop: 6, marginLeft: 4, letterSpacing: 0.4, textTransform: 'uppercase' },
  timeline: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden', paddingVertical: 4 },
  row: { flexDirection: 'row', alignItems: 'stretch', paddingHorizontal: 12, minHeight: 66, gap: 10 },
  timeCol: { width: 54, justifyContent: 'center', alignItems: 'flex-end' },
  rail: { width: 16, alignItems: 'center' },
  railLine: { width: 2, flex: 1 },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: 2 },
  rowBody: { flex: 1, justifyContent: 'center', paddingVertical: 10, gap: 1 },
  note: { flexDirection: 'row', gap: 8, padding: 12, borderRadius: radius.md, alignItems: 'flex-start' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderRadius: radius.md, marginBottom: 8 },
  searchInput: { flex: 1, paddingVertical: 10, fontSize: 15, fontFamily: FONTS.sans },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 10, borderRadius: radius.md },
  optionIcon: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  groupHead: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingTop: 14, paddingBottom: 4 },
  groupCount: { marginLeft: 'auto', paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.pill },
  more: { paddingVertical: 14, alignItems: 'center' },
  quote: { borderLeftWidth: 3, padding: 12, borderRadius: 8 },
});
