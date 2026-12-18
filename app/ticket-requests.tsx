import { useCallback, useMemo, useState } from 'react';
import { Linking, Pressable, ScrollView, Share, StyleSheet, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { showSnackbar } from '@/snackbarStore';
import { listTicketRequests, removeTicketRequest, setTicketRequestStatus } from '@/sources/ticketRequests';
import {
  STATUS_LABEL,
  isOverdue,
  matchesQuery,
  nextStatus,
  releaseLabel,
  releaseSoon,
  routeLabel,
  sortRequests,
  summaryText,
  totalSeats,
  type RequestStatus,
  type TicketRequestData,
} from '@/sources/ticketRequestLogic';
import { addDays, prettyDate, todayStr } from '@/expense/dates';
import { FONTS, radius, useTheme } from '@/expense/theme';
import { Button, Card, Chip, Empty, Row, Screen, T, TopBar } from '@/expense/ui';

type Filter = 'open' | 'booked' | 'all';

/** Ticket requests: people who asked you to book tickets, with the day and the route, so nothing is forgotten. */
export default function TicketRequestsScreen() {
  const { c } = useTheme();
  const router = useRouter();
  const [all, setAll] = useState<TicketRequestData[]>([]);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<Filter>('open');
  const [query, setQuery] = useState('');

  const load = useCallback(async () => setAll(await listTicketRequests()), []);
  useFocusEffect(useCallback(() => {
    load().catch(() => {});
  }, [load]));

  const t = todayStr();
  const tomorrow = addDays(t, 1);
  const visible = useMemo(() => all.filter((r) => !hidden.has(r.id)), [all, hidden]);
  const open = visible.filter((r) => r.status === 'pending');
  const shown = useMemo(() => {
    const byFilter = visible.filter((r) => (filter === 'open' ? r.status === 'pending' : filter === 'booked' ? r.status !== 'pending' : true));
    return sortRequests(byFilter.filter((r) => matchesQuery(r, query)));
  }, [visible, filter, query]);

  const setStatus = async (r: TicketRequestData, status: RequestStatus) => {
    setAll((list) => list.map((x) => (x.id === r.id ? { ...x, status } : x)));
    await setTicketRequestStatus(r.id, status).catch(() => load());
    if (status === 'booked') {
      showSnackbar({
        message: `Marked ${r.person} as booked`,
        actionLabel: 'Undo',
        onAction: () => void setStatus({ ...r, status }, r.status),
      });
    }
  };

  const remove = (r: TicketRequestData) => {
    setHidden((h) => new Set(h).add(r.id));
    showSnackbar({
      message: `Removed ${r.person}'s request`,
      actionLabel: 'Undo',
      onAction: () => setHidden((h) => { const n = new Set(h); n.delete(r.id); return n; }),
      onCommit: async () => {
        await removeTicketRequest(r.id);
        setHidden((h) => { const n = new Set(h); n.delete(r.id); return n; });
        await load();
      },
    });
  };

  const share = async () => {
    const text = summaryText(visible, prettyDate);
    if (!text) {
      showSnackbar({ message: 'Nothing left to book.' });
      return;
    }
    try {
      await Share.share({ message: text });
    } catch {
      // Closed without sharing.
    }
  };

  const call = (phone: string) => void Linking.openURL(`tel:${phone.replace(/[^\d+]/g, '')}`).catch(() => {});

  return (
    <Screen>
      <TopBar
        title="Ticket requests"
        subtitle={open.length ? `${open.length} to book · ${totalSeats(open)} ticket${totalSeats(open) === 1 ? '' : 's'}` : 'Who asked you to book, and when'}
        onBack={() => router.back()}
        right={
          open.length > 0 ? (
            <Pressable onPress={share} accessibilityRole="button" accessibilityLabel="Share the list to book" style={[styles.roundBtn, { backgroundColor: c.well }]}>
              <Ionicons name="share-outline" size={18} color={c.text} />
            </Pressable>
          ) : undefined
        }
      />
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Button title="New request" icon="add" onPress={() => router.push('/ticket-request-edit' as any)} />

        {all.length > 0 ? (
          <>
            <Row style={{ flexWrap: 'wrap' }}>
              <Chip label={`To book${open.length ? ` (${open.length})` : ''}`} active={filter === 'open'} onPress={() => setFilter('open')} />
              <Chip label="Booked & closed" active={filter === 'booked'} onPress={() => setFilter('booked')} />
              <Chip label="All" active={filter === 'all'} onPress={() => setFilter('all')} />
            </Row>
            {all.length > 4 ? (
              <View style={[styles.search, { backgroundColor: c.well }]}>
                <Ionicons name="search" size={16} color={c.sub} />
                <TextInput
                  value={query}
                  onChangeText={setQuery}
                  placeholder="Search a name, place or note"
                  placeholderTextColor={c.faint}
                  style={[styles.searchInput, { color: c.text }]}
                  autoCorrect={false}
                />
              </View>
            ) : null}
          </>
        ) : null}

        {shown.length === 0 ? (
          <Empty
            icon="people-outline"
            title={all.length === 0 ? 'No requests yet' : filter === 'open' ? 'Nothing left to book' : 'Nothing here'}
            hint={all.length === 0 ? 'When someone asks you to take a ticket, save their name, the day and where they are going. It stays here until you have booked it.' : undefined}
          />
        ) : (
          <View style={{ gap: 10 }}>
            {shown.map((r) => {
              const route = routeLabel(r.from, r.to);
              const overdue = isOverdue(r, t);
              const done = r.status !== 'pending';
              return (
                <Card key={r.id} style={{ gap: 8, opacity: r.status === 'cancelled' ? 0.6 : 1 }}>
                  <Pressable onPress={() => router.push({ pathname: '/ticket-request-edit', params: { id: r.id } } as any)} accessibilityRole="button" accessibilityLabel={`Change ${r.person}'s request`}>
                    <Row style={{ gap: 10, alignItems: 'flex-start' }}>
                      <View style={{ flex: 1, gap: 2 }}>
                        <T size={16} weight="700" numberOfLines={1}>{r.person}{r.seats > 1 ? `  ×${r.seats}` : ''}</T>
                        {route ? <T size={14} numberOfLines={1}>{route}</T> : <T size={14} faint>No route yet</T>}
                        <T size={13} sub numberOfLines={1} style={overdue ? { color: c.danger } : undefined}>
                          {r.travelDate ? `${prettyDate(r.travelDate)}${overdue ? ' · day has passed' : ''}` : 'Day not said yet'}
                          {r.ship ? ` · ${r.ship}` : ''}
                        </T>
                        {r.releaseDate ? (
                          <T size={13} weight="600" numberOfLines={1} style={{ color: releaseSoon(r, t, tomorrow) ? c.accent : c.sub }}>
                            {releaseLabel(r, prettyDate)}
                          </T>
                        ) : null}
                        {r.note ? <T size={13} faint numberOfLines={2}>{r.note}</T> : null}
                      </View>
                      <Pressable onPress={() => remove(r)} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Remove ${r.person}'s request`}>
                        <Ionicons name="trash-outline" size={20} color={c.sub} />
                      </Pressable>
                    </Row>
                  </Pressable>
                  <Row style={{ gap: 8, justifyContent: 'space-between' }}>
                    <Pressable
                      onPress={() => void setStatus(r, nextStatus(r.status))}
                      accessibilityRole="button"
                      accessibilityLabel={`${STATUS_LABEL[r.status]}. Tap to change`}
                      style={[styles.status, { backgroundColor: done ? c.accentSoft : c.well }]}
                    >
                      <Ionicons name={done ? 'checkmark-circle' : 'ellipse-outline'} size={16} color={done ? c.accent : c.sub} />
                      <T size={13} weight="600" style={{ color: done ? c.accent : c.text }}>{STATUS_LABEL[r.status]}</T>
                    </Pressable>
                    {r.phone ? (
                      <Pressable onPress={() => call(r.phone!)} accessibilityRole="button" accessibilityLabel={`Call ${r.person}`} style={[styles.status, { backgroundColor: c.well }]}>
                        <Ionicons name="call-outline" size={16} color={c.text} />
                        <T size={13} weight="600">{r.phone}</T>
                      </Pressable>
                    ) : null}
                  </Row>
                </Card>
              );
            })}
          </View>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { padding: 16, paddingBottom: 48, gap: 14 },
  roundBtn: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderRadius: radius.md },
  searchInput: { flex: 1, paddingVertical: 10, fontSize: 15, fontFamily: FONTS.sans },
  status: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingHorizontal: 12, borderRadius: radius.pill },
});
