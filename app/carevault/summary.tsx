import { useLocalSearchParams, useRouter } from 'expo-router';
import { FileText, QrCode } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, Switch, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';
import { desc, eq } from 'drizzle-orm';

import { Button, Chip, Input, Screen } from '@cv/components/ui';
import { useDb } from '@cv/db/DbProvider';
import { doctorSummaries, visitPrep } from '@cv/db/schema';
import { useDbQuery } from '@cv/db/useDbQuery';
import { listTrackedTests } from '@cv/features/labs/queries';
import { useCurrentProfile } from '@cv/features/profiles/hooks';
import { SettingsRow, SettingsSection } from '@cv/features/settings/components/SettingsRow';
import { loadSummaryData } from '@cv/features/summary/data';
import { generateSummaryPdf, shareSummary } from '@cv/features/summary/generate';
import { DEFAULT_SUMMARY_OPTIONS, type SummaryOptions } from '@cv/features/summary/model';
import { formatDisplayDate } from '@cv/lib/dates';
import { strings } from '@cv/lib/strings';
import { toast } from '@cv/store/toast';

type Toggle = Exclude<keyof SummaryOptions, 'visitCount' | 'trendKeys'>;
const TOGGLES: { key: Toggle; label: string }[] = [
  { key: 'personal', label: 'Name, age, sex, blood group' },
  { key: 'allergies', label: 'Allergies & conditions' },
  { key: 'medicines', label: 'Current medicines' },
  { key: 'visits', label: 'Recent visits' },
  { key: 'abnormalLabs', label: 'Lab values outside range (12 months)' },
  { key: 'labTrends', label: 'Lab trends' },
  { key: 'vitals', label: 'Vitals (30 days)' },
  { key: 'notes', label: 'Notes for the doctor' },
  { key: 'questions', label: 'My questions' },
  { key: 'includeContact', label: 'Include my phone number' },
];

export default function SummaryScreen() {
  const { visitId } = useLocalSearchParams<{ visitId?: string }>();
  const db = useDb();
  const router = useRouter();
  const profile = useCurrentProfile();
  const pid = profile?.id ?? '';
  const [o, setO] = useState<SummaryOptions>(DEFAULT_SUMMARY_OPTIONS);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const tracked = useDbQuery((d) => listTrackedTests(d, pid), [pid]);
  const history = useDbQuery(
    (d) =>
      d
        .select()
        .from(doctorSummaries)
        .where(eq(doctorSummaries.profileId, pid))
        .orderBy(desc(doctorSummaries.createdAt))
        .limit(10),
    [pid],
  );
  const prepQuestions = useDbQuery(
    async (d) => {
      if (!visitId) return [] as string[];
      const p = await d.select().from(visitPrep).where(eq(visitPrep.visitId, visitId)).get();
      try {
        return ((p ? JSON.parse(p.questionsJson) : []) as { text: string }[])
          .map((q) => q.text)
          .filter(Boolean);
      } catch {
        return [];
      }
    },
    [visitId],
  );

  const make = async () => {
    if (!pid) return;
    setBusy(true);
    try {
      const data = await loadSummaryData(db, pid, o, {
        notes,
        questions: prepQuestions.data ?? [],
      });
      const path = await generateSummaryPdf(db, pid, data, o);
      await shareSummary(path);
    } catch {
      toast.error(strings.errors.generic);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      noTopInset
      footer={
        <Button
          title="Make PDF and share"
          icon={FileText}
          fullWidth
          loading={busy}
          onPress={() => void make()}
        />
      }
    >
      <Text className="text-base text-neutral-700 dark:text-neutral-300">
        A 1–2 page summary to show a new doctor. It is made on this phone; nothing is uploaded.
      </Text>
      <Button
        title="Show QR code (works offline)"
        icon={QrCode}
        variant="secondary"
        fullWidth
        onPress={() => router.push('/carevault/summary-qr')}
      />

      <SettingsSection title="Include">
        {TOGGLES.map((t) => (
          <SettingsRow
            key={t.key}
            label={t.label}
            right={
              <Switch
                accessibilityLabel={t.label}
                value={o[t.key]}
                onValueChange={(v) => setO({ ...o, [t.key]: v })}
                trackColor={{ true: '#3E7A5A' }}
              />
            }
          />
        ))}
      </SettingsSection>

      {o.visits ? (
        <View className="flex-row gap-2">
          <Chip
            label="Last 5 visits"
            selected={o.visitCount === 5}
            onPress={() => setO({ ...o, visitCount: 5 })}
          />
          <Chip
            label="Last 10 visits"
            selected={o.visitCount === 10}
            onPress={() => setO({ ...o, visitCount: 10 })}
          />
        </View>
      ) : null}

      {o.labTrends && (tracked.data ?? []).filter((t) => t.count >= 2).length ? (
        <View className="gap-2">
          <Text className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
            Tests to chart
          </Text>
          <View className="flex-row flex-wrap gap-2">
            {(tracked.data ?? [])
              .filter((t) => t.count >= 2)
              .map((t) => (
                <Chip
                  key={t.key}
                  label={t.name}
                  selected={o.trendKeys.includes(t.key)}
                  onPress={() =>
                    setO({
                      ...o,
                      trendKeys: o.trendKeys.includes(t.key)
                        ? o.trendKeys.filter((k) => k !== t.key)
                        : [...o.trendKeys, t.key],
                    })
                  }
                />
              ))}
          </View>
        </View>
      ) : null}

      {o.notes ? (
        <Input label="Notes for the doctor" multiline value={notes} onChangeText={setNotes} />
      ) : null}
      {o.questions && (prepQuestions.data?.length ?? 0) > 0 ? (
        <Text className="text-sm text-neutral-600 dark:text-neutral-400">
          {prepQuestions.data?.length} question(s) from your visit plan will be added.
        </Text>
      ) : null}

      {(history.data?.length ?? 0) > 0 ? (
        <SettingsSection title="Made before">
          {history.data!.map((h) => (
            <Pressable
              key={h.id}
              accessibilityRole="button"
              onPress={() => void shareSummary(h.filePath)}
              className="min-h-12 justify-center border-b border-neutral-100 px-4 py-2 dark:border-neutral-800"
            >
              <Text className="text-base text-neutral-900 dark:text-neutral-50">
                Summary · {formatDisplayDate(h.createdAt.slice(0, 10))}
              </Text>
            </Pressable>
          ))}
        </SettingsSection>
      ) : null}
    </Screen>
  );
}
