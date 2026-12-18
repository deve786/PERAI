import { useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { KeyboardLift } from '@/components/KeyboardLift';
import { BottomSheet } from '@/components/BottomSheet';
import { notificationsAllowed } from '@/reminders';
import { showSnackbar } from '@/snackbarStore';
import { PORTS, shipKeyOf } from '@/sources/shipLogic';
import { loadShipChoices, stripPrefix, type ShipChoice } from '@/sources/shipChoices';
import { addTicketRequest, getTicketRequest, listTicketRequests, updateTicketRequest } from '@/sources/ticketRequests';
import { cleanRequest, clockLabel, STATUS_LABEL, type RequestStatus, type TicketRequestData } from '@/sources/ticketRequestLogic';
import { fromStr, prettyDate, toStr, todayStr } from '@/expense/dates';
import { FONTS, radius, useTheme } from '@/expense/theme';
import { Button, Chip, Field, Label, Row, Screen, Segmented, T, TopBar } from '@/expense/ui';

const PLACES = Object.keys(PORTS);

/** Add or change one ticket request: who asked, which day, from where to where. */
export default function TicketRequestEdit() {
  const { c } = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [loaded, setLoaded] = useState(!id);
  const [people, setPeople] = useState<TicketRequestData[]>([]);

  const [person, setPerson] = useState('');
  const [phone, setPhone] = useState('');
  const [anyDay, setAnyDay] = useState(true);
  const [day, setDay] = useState(todayStr());
  const [pickingDay, setPickingDay] = useState(false);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [seats, setSeats] = useState(1);
  const [ship, setShip] = useState('');
  const [ships, setShips] = useState<ShipChoice[]>([]);
  const [pickingShip, setPickingShip] = useState(false);
  const [shipQuery, setShipQuery] = useState('');
  const [anyRelease, setAnyRelease] = useState(true);
  const [releaseDay, setReleaseDay] = useState(todayStr());
  const [releaseTime, setReleaseTime] = useState<string | null>(null);
  const [pickingRelease, setPickingRelease] = useState(false);
  const [pickingTime, setPickingTime] = useState(false);
  const [note, setNote] = useState('');
  const [status, setStatus] = useState<RequestStatus>('pending');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    listTicketRequests().then(setPeople).catch(() => {});
    loadShipChoices().then(setShips).catch(() => {});
    if (!id) return;
    getTicketRequest(id)
      .then((r) => {
        if (r) {
          setPerson(r.person);
          setPhone(r.phone ?? '');
          setAnyDay(!r.travelDate);
          if (r.travelDate) setDay(r.travelDate);
          setFrom(r.from ?? '');
          setTo(r.to ?? '');
          setSeats(r.seats);
          setShip(r.ship ?? '');
          setAnyRelease(!r.releaseDate);
          if (r.releaseDate) setReleaseDay(r.releaseDate);
          setReleaseTime(r.releaseTime);
          setNote(r.note ?? '');
          setStatus(r.status);
        }
      })
      .finally(() => setLoaded(true));
  }, [id]);

  // People you have booked for before, newest first, so a name is one tap.
  const recent = useMemo(() => {
    const seen = new Set<string>();
    const out: TicketRequestData[] = [];
    for (const p of people) {
      const k = p.person.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        out.push(p);
      }
    }
    return out.slice(0, 8);
  }, [people]);
  const typed = person.trim().toLowerCase();
  const nameChips = id ? [] : recent.filter((p) => !typed || (p.person.toLowerCase().includes(typed) && p.person.toLowerCase() !== typed));

  const swap = () => {
    setFrom(to);
    setTo(from);
  };

  const save = async () => {
    const clean = cleanRequest({ person, phone, from, to, ship, note, seats });
    if (!clean.person) {
      showSnackbar({ message: 'Write who asked for the ticket.' });
      return;
    }
    setSaving(true);
    try {
      const input = {
        ...clean,
        travelDate: anyDay ? null : day,
        releaseDate: anyRelease ? null : releaseDay,
        releaseTime: anyRelease ? null : releaseTime,
        status,
      };
      // An alert that can never ring is no use: ask for permission now.
      if (!anyRelease) await notificationsAllowed(true).catch(() => false);
      if (id) await updateTicketRequest(id, input);
      else await addTicketRequest(input);
      router.back();
    } catch {
      setSaving(false);
      showSnackbar({ message: 'Could not save. Please try again.' });
    }
  };

  const placeChips = (value: string, set: (v: string) => void) => (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ marginTop: -6, marginBottom: 12 }}>
      {PLACES.map((p) => (
        <Chip key={p} label={p} active={value.trim().toLowerCase() === p.toLowerCase()} onPress={() => set(p)} />
      ))}
    </ScrollView>
  );

  if (!loaded) return <Screen><TopBar title="Ticket request" onBack={() => router.back()} /></Screen>;

  return (
    <Screen>
      <TopBar title={id ? 'Change request' : 'New request'} onBack={() => router.back()} />
      <KeyboardLift style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <Field label="Who asked" value={person} onChangeText={setPerson} placeholder="Name" autoCapitalize="words" returnKeyType="next" />
          {nameChips.length > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ marginTop: -6, marginBottom: 12 }}>
              {nameChips.map((p) => (
                <Chip
                  key={p.id}
                  label={p.person}
                  icon="person-outline"
                  onPress={() => {
                    setPerson(p.person);
                    if (!phone && p.phone) setPhone(p.phone);
                  }}
                />
              ))}
            </ScrollView>
          ) : null}
          <Field label="Phone (optional)" value={phone} onChangeText={setPhone} placeholder="So you can call or message them" keyboardType="phone-pad" />

          <View style={{ marginBottom: 16 }}>
            <Label>Day they want to travel</Label>
            <Segmented
              options={[{ key: 'any', label: 'Not said yet' }, { key: 'day', label: 'A day' }]}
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

          <Row style={{ alignItems: 'flex-start', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Field label="From" value={from} onChangeText={setFrom} placeholder="Place" autoCapitalize="words" containerStyle={{ marginBottom: 10 }} />
            </View>
            <Pressable onPress={swap} accessibilityRole="button" accessibilityLabel="Swap from and to" style={[styles.swap, { backgroundColor: c.well }]}>
              <Ionicons name="swap-horizontal" size={20} color={c.text} />
            </Pressable>
            <View style={{ flex: 1 }}>
              <Field label="To" value={to} onChangeText={setTo} placeholder="Place" autoCapitalize="words" containerStyle={{ marginBottom: 10 }} />
            </View>
          </Row>
          <T size={12} sub style={{ marginBottom: 6 }}>Tap a place to fill From, then To (type any other place)</T>
          {placeChips(from, setFrom)}
          {placeChips(to, setTo)}

          <View style={{ marginBottom: 16 }}>
            <Label>How many tickets</Label>
            <Row style={{ gap: 14 }}>
              <Pressable onPress={() => setSeats(Math.max(1, seats - 1))} accessibilityRole="button" accessibilityLabel="One fewer" style={[styles.step, { backgroundColor: c.well }]}>
                <Ionicons name="remove" size={22} color={c.text} />
              </Pressable>
              <T size={22} weight="700" style={{ minWidth: 32, textAlign: 'center' }}>{seats}</T>
              <Pressable onPress={() => setSeats(Math.min(50, seats + 1))} accessibilityRole="button" accessibilityLabel="One more" style={[styles.step, { backgroundColor: c.well }]}>
                <Ionicons name="add" size={22} color={c.text} />
              </Pressable>
            </Row>
          </View>

          <View style={{ marginBottom: 16 }}>
            <Label>Ship (optional)</Label>
            <Pressable onPress={() => setPickingShip(true)} accessibilityRole="button" accessibilityLabel="Choose a ship" style={[styles.field, { borderColor: c.border, backgroundColor: c.card }]}>
              <Ionicons name="boat-outline" size={18} color={c.sub} />
              <T size={15} style={{ flex: 1 }} faint={!ship}>{ship || 'Any ship / not said'}</T>
              <Ionicons name="chevron-down" size={18} color={c.sub} />
            </Pressable>
          </View>

          <View style={{ marginBottom: 16 }}>
            <Label>Ticket release (when booking opens)</Label>
            <T size={12} sub style={{ marginTop: -4, marginBottom: 8 }}>You get an alert 1 day, 1 hour and 30 minutes before. With no time, at 9 am the day before and on the day.</T>
            <Segmented
              options={[{ key: 'any', label: 'Not known' }, { key: 'day', label: 'A day' }]}
              value={anyRelease ? 'any' : 'day'}
              onChange={(k) => setAnyRelease(k === 'any')}
            />
            {!anyRelease ? (
              <View style={{ marginTop: 10 }}>
                <Row style={{ flexWrap: 'wrap' }}>
                  <Chip label={prettyDate(releaseDay)} icon="calendar-outline" active={pickingRelease} onPress={() => { setPickingRelease(!pickingRelease); setPickingTime(false); }} />
                  <Chip
                    label={releaseTime ? clockLabel(releaseTime) : 'Add the time'}
                    icon="time-outline"
                    active={pickingTime}
                    onPress={() => { setPickingTime(!pickingTime); setPickingRelease(false); }}
                  />
                  {releaseTime ? <Chip label="No time" icon="close" onPress={() => { setReleaseTime(null); setPickingTime(false); }} /> : null}
                </Row>
                {pickingRelease ? (
                  <DateTimePicker
                    value={fromStr(releaseDay)}
                    mode="date"
                    display={Platform.OS === 'ios' ? 'inline' : 'default'}
                    onChange={(event, d) => {
                      if (Platform.OS !== 'ios') setPickingRelease(false);
                      if (d && event.type !== 'dismissed') setReleaseDay(toStr(d));
                    }}
                  />
                ) : null}
                {pickingTime ? (
                  <DateTimePicker
                    value={(() => {
                      const d = new Date();
                      const [h, m] = (releaseTime ?? '10:00').split(':').map(Number);
                      d.setHours(h, m, 0, 0);
                      return d;
                    })()}
                    mode="time"
                    is24Hour={false}
                    display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                    onChange={(event, d) => {
                      if (Platform.OS !== 'ios') setPickingTime(false);
                      if (d && event.type !== 'dismissed') {
                        setReleaseTime(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`);
                      }
                    }}
                  />
                ) : null}
              </View>
            ) : null}
          </View>
          <Field label="Note (optional)" value={note} onChangeText={setNote} placeholder="Window seat, paid advance, ID details…" multiline />

          {id ? (
            <View style={{ marginBottom: 16 }}>
              <Label>Status</Label>
              <Row style={{ flexWrap: 'wrap' }}>
                {(['pending', 'booked', 'cancelled'] as RequestStatus[]).map((s) => (
                  <Chip key={s} label={STATUS_LABEL[s]} active={status === s} onPress={() => setStatus(s)} />
                ))}
              </Row>
            </View>
          ) : null}

          <Button title={id ? 'Save changes' : 'Save request'} onPress={save} disabled={saving} />
        </ScrollView>
      </KeyboardLift>

      {/* Ship dropdown */}
      <BottomSheet visible={pickingShip} onClose={() => { setPickingShip(false); setShipQuery(''); }} title="Choose a ship">
        <View style={[styles.search, { backgroundColor: c.well }]}>
          <Ionicons name="search" size={16} color={c.sub} />
          <TextInput
            value={shipQuery}
            onChangeText={setShipQuery}
            placeholder="Search, or type a name"
            placeholderTextColor={c.faint}
            style={[styles.searchInput, { color: c.text }]}
            autoCorrect={false}
          />
        </View>
        <Pressable onPress={() => { setShip(''); setPickingShip(false); setShipQuery(''); }} accessibilityRole="button" style={styles.option}>
          <T size={15} weight="600">Any ship / not said</T>
        </Pressable>
        {shipQuery.trim() && !ships.some((x) => (x.name ?? '').toLowerCase() === shipQuery.trim().toLowerCase()) ? (
          <Pressable onPress={() => { setShip(shipQuery.trim()); setPickingShip(false); setShipQuery(''); }} accessibilityRole="button" style={styles.option}>
            <T size={15} weight="600" style={{ color: c.accent }}>Use “{shipQuery.trim()}”</T>
          </Pressable>
        ) : null}
        {ships
          .filter((x) => !shipQuery.trim() || (x.name ?? '').toLowerCase().includes(shipQuery.trim().toLowerCase()))
          .map((x) => (
            <Pressable
              key={x.key ?? x.name}
              onPress={() => { setShip(x.name ?? ''); setPickingShip(false); setShipQuery(''); }}
              accessibilityRole="button"
              style={({ pressed }) => [styles.option, pressed && { backgroundColor: c.well }]}
            >
              <T size={15}>{x.name}</T>
            </Pressable>
          ))}
      </BottomSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { padding: 16, paddingBottom: 48 },
  swap: { width: 40, height: 40, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', marginTop: 34 },
  field: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingHorizontal: 14, borderRadius: radius.md, borderWidth: 1 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderRadius: radius.md, marginBottom: 8 },
  searchInput: { flex: 1, paddingVertical: 10, fontSize: 15, fontFamily: FONTS.sans },
  option: { paddingVertical: 13, paddingHorizontal: 10, borderRadius: radius.md },
  step: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});
