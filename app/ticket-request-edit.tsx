import { useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { KeyboardLift } from '@/components/KeyboardLift';
import { showSnackbar } from '@/snackbarStore';
import { PORTS } from '@/sources/shipLogic';
import { addTicketRequest, getTicketRequest, listTicketRequests, updateTicketRequest } from '@/sources/ticketRequests';
import { cleanRequest, STATUS_LABEL, type RequestStatus, type TicketRequestData } from '@/sources/ticketRequestLogic';
import { fromStr, prettyDate, toStr, todayStr } from '@/expense/dates';
import { radius, useTheme } from '@/expense/theme';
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
  const [note, setNote] = useState('');
  const [status, setStatus] = useState<RequestStatus>('pending');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    listTicketRequests().then(setPeople).catch(() => {});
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
      const input = { ...clean, travelDate: anyDay ? null : day, status };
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

          <Field label="Ship (optional)" value={ship} onChangeText={setShip} placeholder="If they named one" autoCapitalize="words" />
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
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { padding: 16, paddingBottom: 48 },
  swap: { width: 40, height: 40, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', marginTop: 34 },
  step: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});
