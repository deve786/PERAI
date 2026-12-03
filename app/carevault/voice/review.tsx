import { prescriptionMedicineSchema } from '@shared/schemas';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Text } from '@cv/components/ui/Text';
import { eq } from 'drizzle-orm';
import { z } from 'zod';

import { Button, Chip, DatePicker, Screen } from '@cv/components/ui';
import { useDb } from '@cv/db/DbProvider';
import { visits } from '@cv/db/schema';
import { redactForAI } from '@cv/features/ai/redact';
import { sendOnce } from '@cv/features/assistant/transport';
import { MedicineEditor } from '@cv/features/medicines/components/MedicineEditor';
import {
  checkDraft,
  draftFromPrescription,
  emptyDraft,
  type MedicineDraft,
} from '@cv/features/medicines/model';
import { rescheduleDoseNotifications } from '@cv/features/medicines/doseNotifications';
import { insertMedicineDrafts } from '@cv/features/medicines/queries';
import { useCurrentProfile } from '@cv/features/profiles/hooks';
import { syncVisitReminders } from '@cv/features/reminders/sync';
import { reindexVisit } from '@cv/features/search/indexer';
import { followUpFromParsed, type FollowUpSuggestion } from '@cv/features/visits/followUp';
import { getVoiceNote } from '@cv/features/voice/queries';
import { formatDisplayDate, todayIso } from '@cv/lib/dates';
import { nowIso } from '@cv/lib/ids';
import { strings } from '@cv/lib/strings';
import { toast } from '@cv/store/toast';

const extractSchema = z.object({
  medicines: z
    .array(
      prescriptionMedicineSchema
        .partial({ slots: true, form: true, dose_amount: true })
        .extend({ name: z.string().min(1) }),
    )
    .default([]),
  follow_up: z
    .object({
      after_days: z.number().nullable().default(null),
      date: z.string().nullable().default(null),
      text_as_written: z.string().nullable().default(null),
    })
    .nullable()
    .default(null),
});

/** Medicines / follow-up found in a voice note. Nothing is saved until "Confirm & save". */
export default function VoiceReview() {
  const { noteId } = useLocalSearchParams<{ noteId: string }>();
  const db = useDb();
  const router = useRouter();
  const profile = useCurrentProfile();
  const [loading, setLoading] = useState(true);
  const [visitId, setVisitId] = useState<string | null>(null);
  const [meds, setMeds] = useState<MedicineDraft[]>([]);
  const [fu, setFu] = useState<FollowUpSuggestion | null>(null);
  const [useFu, setUseFu] = useState(true);
  const [fuDate, setFuDate] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const n = await getVoiceNote(db, noteId);
      if (!n?.transcript || !profile) return setLoading(false);
      setVisitId(n.visitId);
      try {
        const r = await sendOnce({
          messages: [
            {
              role: 'user',
              text: redactForAI(n.transcript, { name: profile.name, phone: profile.phone }),
            },
          ],
          round: 0,
          today: todayIso(),
          context: null,
          stream: false,
          task: 'extract_note',
        });
        const parsed = extractSchema.safeParse(
          JSON.parse(r.text.replace(/^```(?:json)?\s*|\s*```$/g, '')),
        );
        if (parsed.success) {
          setMeds(
            parsed.data.medicines.map((m) =>
              draftFromPrescription(prescriptionMedicineSchema.parse({ slots: [], ...m })),
            ),
          );
          const f = followUpFromParsed(
            parsed.data.follow_up && {
              after_days: parsed.data.follow_up.after_days,
              date: parsed.data.follow_up.date,
              text_as_written: parsed.data.follow_up.text_as_written,
            },
            todayIso(),
          );
          setFu(f);
          setFuDate(f?.date ?? null);
        } else toast.error('The answer could not be read. Add items by hand.');
      } catch {
        toast.error('Could not reach the assistant. Are you online?');
      } finally {
        setLoading(false);
      }
    })();
  }, [db, noteId, profile]);

  const confirm = async () => {
    if (!profile || !visitId) return;
    const bad = meds.map((m) => checkDraft(m).errors[0]).find(Boolean);
    if (bad) return toast.error(bad);
    await db.transaction(async (tx) => {
      if (meds.length)
        await insertMedicineDrafts(tx, meds, { profileId: profile.id, visitId, documentId: null });
      if (fu && useFu && fuDate)
        await tx
          .update(visits)
          .set({ followUpDate: fuDate, followUpSource: 'suggested', updatedAt: nowIso() })
          .where(eq(visits.id, visitId));
      await reindexVisit(tx, visitId);
    });
    await syncVisitReminders(db, visitId);
    if (meds.length) await rescheduleDoseNotifications(db);
    toast.success(
      [
        meds.length ? `${meds.length} medicine(s) added` : null,
        fu && useFu && fuDate ? `follow-up on ${formatDisplayDate(fuDate)}` : null,
      ]
        .filter(Boolean)
        .join('; ') || 'Nothing to save',
    );
    router.back();
  };

  return (
    <Screen
      noTopInset
      footer={
        <Button
          title="Confirm & save"
          fullWidth
          disabled={loading}
          onPress={() => void confirm()}
        />
      }
    >
      {loading ? <Text className="text-base text-neutral-500">Reading the voice note…</Text> : null}
      {!loading && !meds.length && !fu ? (
        <Text className="text-base text-neutral-600 dark:text-neutral-400">
          No medicines or follow-up were found in this note.
        </Text>
      ) : null}
      {meds.map((m, i) => (
        <MedicineEditor
          key={m.key}
          draft={m}
          showConfidence
          onChange={(d) => setMeds(meds.map((x, j) => (j === i ? d : x)))}
          onRemove={() => setMeds(meds.filter((_, j) => j !== i))}
        />
      ))}
      {!loading ? (
        <Button
          title="Add a medicine"
          variant="secondary"
          fullWidth
          onPress={() => setMeds([...meds, emptyDraft()])}
        />
      ) : null}
      {fu ? (
        <View className="gap-2 rounded-card border border-accent p-4">
          <Text className="text-base text-neutral-800 dark:text-neutral-200">
            {fu.text ? `Said “${fu.text}” → ` : ''}
            {formatDisplayDate(fu.date)}. Set follow-up?
          </Text>
          <View className="flex-row gap-2">
            <Chip label="Accept" selected={useFu} onPress={() => setUseFu(true)} />
            <Chip label="Ignore" selected={!useFu} onPress={() => setUseFu(false)} />
          </View>
          {useFu ? (
            <DatePicker
              label="Follow-up date"
              value={fuDate}
              onChange={setFuDate}
              minimumDate={new Date()}
            />
          ) : null}
        </View>
      ) : null}
      <Text className="text-center text-sm text-neutral-500">{strings.ai.disclaimer}</Text>
    </Screen>
  );
}
