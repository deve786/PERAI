import { FlashList } from '@shopify/flash-list';
import { useRouter } from 'expo-router';
import { Clock, Search as SearchIcon, X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { Chip, EmptyState, Input, useThemeColors } from '@cv/components/ui';
import type { DocumentType } from '@cv/db/schema';
import { useDb } from '@cv/db/DbProvider';
import { useDbQuery } from '@cv/db/useDbQuery';
import {
  addRecentSearch,
  clearRecentSearches,
  getRecentSearches,
  listVisitYears,
  searchVisits,
} from '@cv/features/search/queries';
import { buildFtsQuery, splitHighlights } from '@cv/features/search/query';
import { VisitRow } from '@cv/features/visits/components/VisitRow';
import { DOC_TYPE_META } from '@cv/lib/docTypes';
import { useAppStore } from '@cv/store/app';

const TYPES: DocumentType[] = ['op_ticket', 'prescription', 'lab_report', 'bill'];

function Snippet({ text }: { text: string }) {
  return (
    <Text className="px-1 pt-1 text-sm text-neutral-600 dark:text-neutral-400" numberOfLines={2}>
      {splitHighlights(text).map((p, i) =>
        p.hit ? (
          <Text
            key={i}
            className="bg-amber-200 font-semibold text-neutral-900 dark:bg-amber-700 dark:text-white"
          >
            {p.text}
          </Text>
        ) : (
          <Text key={i}>{p.text}</Text>
        ),
      )}
    </Text>
  );
}

export default function SearchScreen() {
  const router = useRouter();
  const db = useDb();
  const colors = useThemeColors();
  const currentProfileId = useAppStore((s) => s.currentProfileId);

  const [text, setText] = useState('');
  const [debounced, setDebounced] = useState('');
  const [allProfiles, setAllProfiles] = useState(false);
  const [docType, setDocType] = useState<DocumentType | null>(null);
  const [year, setYear] = useState<string | null>(null);
  const profileId = allProfiles ? null : currentProfileId;

  useEffect(() => {
    const t = setTimeout(() => setDebounced(text), 150);
    return () => clearTimeout(t);
  }, [text]);

  const results = useDbQuery(
    (d) => searchVisits(d, { text: debounced, profileId, docType, year }),
    [debounced, profileId, docType, year],
  );
  const years = useDbQuery((d) => listVisitYears(d, profileId), [profileId]);
  const recent = useDbQuery((d) => getRecentSearches(d), []);

  const searching = buildFtsQuery(debounced) !== null;
  const rows = results.data ?? [];

  const open = (visitId: string) => {
    void addRecentSearch(db, debounced);
    router.push(`/carevault/visit/${visitId}`);
  };

  return (
    <View className="flex-1 bg-white dark:bg-neutral-950">
      <View className="gap-3 px-4 pb-2 pt-4">
        <Input
          accessibilityLabel="Search visits"
          placeholder="OP number, doctor, hospital, medicine…"
          value={text}
          onChangeText={setText}
          returnKeyType="search"
          autoCorrect={false}
          onSubmitEditing={() => void addRecentSearch(db, text)}
          prefix={<SearchIcon size={20} color={colors.muted} style={{ marginRight: 8 }} />}
          suffix={
            text ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Clear search"
                onPress={() => setText('')}
                className="h-12 w-10 items-center justify-center"
              >
                <X size={20} color={colors.muted} />
              </Pressable>
            ) : null
          }
        />

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerClassName="gap-2"
        >
          <Chip
            label="All profiles"
            selected={allProfiles}
            onPress={() => setAllProfiles((v) => !v)}
          />
          {TYPES.map((t) => (
            <Chip
              key={t}
              label={DOC_TYPE_META[t].label}
              selected={docType === t}
              onPress={() => setDocType(docType === t ? null : t)}
            />
          ))}
          {(years.data ?? []).map((y) => (
            <Chip
              key={y}
              label={y}
              selected={year === y}
              onPress={() => setYear(year === y ? null : y)}
            />
          ))}
        </ScrollView>
      </View>

      {searching ? (
        <FlashList
          data={rows}
          keyboardShouldPersistTaps="handled"
          keyExtractor={(r) => r.visit.id}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 100 }}
          ItemSeparatorComponent={() => <View className="h-3" />}
          renderItem={({ item }) => (
            <View>
              <VisitRow visit={item.visit} onPress={() => open(item.visit.id)} />
              <Snippet text={item.snippet} />
            </View>
          )}
          ListEmptyComponent={
            results.loading ? null : (
              <EmptyState
                icon={SearchIcon}
                title="No matches"
                body="Try a different word, or part of an OP number."
              />
            )
          }
        />
      ) : (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerClassName="gap-2 px-4 pb-24"
        >
          {(recent.data ?? []).length > 0 ? (
            <>
              <View className="flex-row items-center justify-between">
                <Text className="text-sm font-semibold uppercase tracking-wide text-neutral-500">
                  Recent searches
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void clearRecentSearches(db).then(() => recent.refresh())}
                  className="min-h-12 justify-center"
                >
                  <Text className="text-base text-accent">Clear</Text>
                </Pressable>
              </View>
              {recent.data?.map((r) => (
                <Pressable
                  key={r}
                  accessibilityRole="button"
                  accessibilityLabel={`Search ${r}`}
                  onPress={() => setText(r)}
                  className="min-h-12 flex-row items-center gap-3 border-b border-neutral-100 dark:border-neutral-800"
                >
                  <Clock size={18} color={colors.muted} />
                  <Text className="text-base text-neutral-800 dark:text-neutral-200">{r}</Text>
                </Pressable>
              ))}
            </>
          ) : (
            <EmptyState
              icon={SearchIcon}
              title="Find any visit in seconds"
              body="Search by OP number, doctor, hospital, diagnosis, tag, or text read from your scanned papers."
            />
          )}
        </ScrollView>
      )}
    </View>
  );
}
