import { useLocalSearchParams, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { CheckSquare, FileHeart, Square } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';
import { and, eq, inArray, isNull } from 'drizzle-orm';

import { Button, Card, Input, Screen } from '@cv/components/ui';
import { useDb } from '@cv/db/DbProvider';
import { documents, profiles, visits } from '@cv/db/schema';
import { useDbQuery } from '@cv/db/useDbQuery';
import { uriFor } from '@cv/features/documents/storage';
import { SymptomForm } from '@cv/features/prep/components/SymptomForm';
import type { PrepQuestion } from '@cv/features/prep/model';
import { getOrCreatePrep, listSymptoms, loadSince, savePrep } from '@cv/features/prep/queries';
import { suggestQuestions } from '@cv/features/prep/suggest';
import { SuggestButton } from '@cv/features/prep/components/SuggestButton';
import { toast } from '@cv/store/toast';
import { daysUntil, formatDisplayDate, todayIso } from '@cv/lib/dates';
import { DOC_TYPE_META } from '@cv/lib/docTypes';

const H = ({ children }: { children: string }) => (
  <Text
    accessibilityRole="header"
    className="mt-2 text-lg font-semibold text-neutral-900 dark:text-neutral-50"
  >
    {children}
  </Text>
);

export default function PrepScreen() {
  const { visitId } = useLocalSearchParams<{ visitId: string }>();
  const db = useDb();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const visit = useDbQuery(
    async (d) => (await d.select().from(visits).where(eq(visits.id, visitId)).get()) ?? null,
    [visitId],
  );
  const prep = useDbQuery((d) => getOrCreatePrep(d, visitId), [visitId]);
  const since = useDbQuery((d) => loadSince(d, visitId), [visitId]);
  const pid = visit.data?.profileId ?? '';
  const symptoms = useDbQuery((d) => listSymptoms(d, pid, visitId), [pid, visitId]);
  const profile = useDbQuery(
    async (d) => (await d.select().from(profiles).where(eq(profiles.id, pid)).get()) ?? null,
    [pid],
  );
  const allDocs = useDbQuery(
    (d) =>
      d
        .select()
        .from(documents)
        .where(
          and(
            eq(documents.profileId, pid),
            isNull(documents.deletedAt),
            inArray(documents.type, ['lab_report', 'prescription', 'op_ticket', 'scan_report']),
          ),
        ),
    [pid],
  );
  const [newQ, setNewQ] = useState('');
  const [showReports, setShowReports] = useState(false);
  const [suggested, setSuggested] = useState<string[]>([]);

  const p = prep.data;
  const v = visit.data;
  if (!p || !v) return <Screen noTopInset>{null}</Screen>;
  const follow = v.followUpDate;
  const after = follow ? follow < todayIso() : false;
  const carry = (allDocs.data ?? []).filter((d) => p.reports.includes(d.id));

  const setQuestions = (questions: PrepQuestion[]) =>
    void savePrep(db, visitId, { questions }).then(() => prep.refresh());

  return (
    <Screen noTopInset>
      <Card className="gap-1">
        <Text className="text-xl font-bold text-neutral-900 dark:text-neutral-50">
          {follow ? `Follow-up ${formatDisplayDate(follow)}` : 'Planned visit'}
        </Text>
        {follow && !after ? (
          <Text className="text-base text-neutral-600 dark:text-neutral-400">
            In {daysUntil(follow)} day(s) · for {profile.data?.name ?? ''}
          </Text>
        ) : null}
      </Card>

      {after && p.prep.status !== 'done' ? (
        <Card className="gap-2 border-accent">
          <Text className="text-base font-semibold text-neutral-900 dark:text-neutral-50">
            How did it go?
          </Text>
          <Text className="text-base text-neutral-700 dark:text-neutral-300">
            Add the new prescription so your records stay complete.
          </Text>
          <Button
            title="Add the new visit"
            onPress={async () => {
              await savePrep(db, visitId, { status: 'done' });
              router.push({ pathname: '/carevault/visit/new', params: { fromVisit: visitId } });
            }}
          />
        </Card>
      ) : null}

      <H>Since last visit</H>
      <Card className="gap-1">
        {(since.data?.lines ?? []).map((l) => (
          <Text key={l} className="text-base text-neutral-700 dark:text-neutral-300">
            • {l}
          </Text>
        ))}
      </Card>

      <H>Symptoms</H>
      {(symptoms.data ?? []).map((s) => (
        <Text key={s.id} className="text-base text-neutral-700 dark:text-neutral-300">
          • {s.symptom} ({s.severity}/5){s.startedOn ? `, since ${s.startedOn}` : ''}
        </Text>
      ))}
      <SymptomForm profileId={pid} linkedVisitId={visitId} onSaved={() => symptoms.refresh()} />

      <H>Questions for the doctor</H>
      {p.questions.map((q, i) => (
        <View
          key={`${q.text}-${i}`}
          className="gap-1 rounded-card border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-900"
        >
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: q.asked }}
            onPress={() =>
              setQuestions(p.questions.map((x, j) => (j === i ? { ...x, asked: !x.asked } : x)))
            }
            className="min-h-12 flex-row items-center gap-3"
          >
            {q.asked ? (
              <CheckSquare size={24} color="#3E7A5A" />
            ) : (
              <Square size={24} color="#6B7280" />
            )}
            <Text
              className={`flex-1 text-base ${q.asked ? 'text-neutral-500 line-through' : 'text-neutral-900 dark:text-neutral-50'}`}
            >
              {q.text}
            </Text>
          </Pressable>
          {q.asked ? (
            <Input
              placeholder="What the doctor said (optional)"
              value={q.answerNote}
              onChangeText={(answerNote) =>
                setQuestions(p.questions.map((x, j) => (j === i ? { ...x, answerNote } : x)))
              }
            />
          ) : null}
        </View>
      ))}
      <View className="flex-row items-end gap-2">
        <View className="flex-1">
          <Input label="Add a question" value={newQ} onChangeText={setNewQ} />
        </View>
        <Button
          title="Add"
          onPress={() => {
            if (!newQ.trim()) return;
            setQuestions([...p.questions, { text: newQ.trim(), asked: false, answerNote: '' }]);
            setNewQ('');
          }}
        />
      </View>

      <SuggestButton
        onSuggest={async () => {
          if (!since.data || !profile.data) return;

          try {
            const list = await suggestQuestions(
              since.data,
              (symptoms.data ?? []).map((s) => ({ symptom: s.symptom, severity: s.severity })),
              p.questions.map((q) => q.text),
              { name: profile.data.name, phone: profile.data.phone },
              todayIso(),
            );

            setSuggested(list);

            if (!list.length) toast.info('No new questions to suggest.');
          } catch {
            toast.error('Could not reach the assistant. Are you online?');
          }
        }}
      />

      {suggested.map((s) => (
        <View
          key={s}
          className="flex-row items-center gap-2 rounded-card border border-dashed border-accent p-3"
        >
          <Text className="flex-1 text-base text-neutral-800 dark:text-neutral-200">{s}</Text>

          <Button
            title="Add"

            variant="secondary"

            onPress={() => {
              setQuestions([...p.questions, { text: s, asked: false, answerNote: '' }]);

              setSuggested(suggested.filter((x) => x !== s));
            }}
          />
        </View>
      ))}

      <H>Reports to carry</H>
      {(allDocs.data ?? []).map((d) => {
        const on = p.reports.includes(d.id);
        return (
          <Pressable
            key={d.id}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            onPress={() =>
              void savePrep(db, visitId, {
                reports: on ? p.reports.filter((x) => x !== d.id) : [...p.reports, d.id],
              }).then(() => prep.refresh())
            }
            className="min-h-12 flex-row items-center gap-3"
          >
            {on ? <CheckSquare size={24} color="#3E7A5A" /> : <Square size={24} color="#6B7280" />}
            <Text className="flex-1 text-base text-neutral-800 dark:text-neutral-200">
              {DOC_TYPE_META[d.type].label} · {formatDisplayDate(d.createdAt.slice(0, 10))}
            </Text>
          </Pressable>
        );
      })}
      {carry.length ? (
        <Button
          title={showReports ? 'Hide reports' : 'Show all at hospital'}
          variant="secondary"
          fullWidth
          onPress={() => setShowReports((s) => !s)}
        />
      ) : null}
      {showReports ? (
        <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false}>
          {carry.map((d) => (
            <Pressable key={d.id} onPress={() => router.push(`/carevault/document/${d.id}`)}>
              <Image
                source={{ uri: uriFor(d.filePath) }}
                style={{ width: width - 32, height: 480 }}
                contentFit="contain"
                accessibilityLabel={DOC_TYPE_META[d.type].label}
              />
            </Pressable>
          ))}
        </ScrollView>
      ) : null}

      <H>Checklist</H>
      {p.checklist.map((c, i) => (
        <Pressable
          key={c.text}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: c.done }}
          onPress={() =>
            void savePrep(db, visitId, {
              checklist: p.checklist.map((x, j) => (j === i ? { ...x, done: !x.done } : x)),
            }).then(() => prep.refresh())
          }
          className="min-h-12 flex-row items-center gap-3"
        >
          {c.done ? (
            <CheckSquare size={24} color="#3E7A5A" />
          ) : (
            <Square size={24} color="#6B7280" />
          )}
          <Text className="flex-1 text-base text-neutral-800 dark:text-neutral-200">{c.text}</Text>
        </Pressable>
      ))}

      <Button
        title="Make doctor summary"
        icon={FileHeart}
        fullWidth
        onPress={() => router.push({ pathname: '/carevault/summary', params: { visitId } })}
      />
    </Screen>
  );
}
