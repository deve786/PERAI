import { useRouter } from 'expo-router';
import { Mic } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { Text } from '@cv/components/ui/Text';
import { eq } from 'drizzle-orm';

import { Button, Card, Input } from '@cv/components/ui';
import { useDb } from '@cv/db/DbProvider';
import { visits, type VoiceNote } from '@cv/db/schema';
import { useDbQuery } from '@cv/db/useDbQuery';
import { useAiRunState } from '@cv/features/ai/runState';
import { sendOnce } from '@cv/features/assistant/transport';
import { redactForAI } from '@cv/features/ai/redact';
import { useCurrentProfile } from '@cv/features/profiles/hooks';
import { reindexVisit } from '@cv/features/search/indexer';
import { confirmAsync } from '@cv/lib/confirm';
import { formatDisplayDate, todayIso } from '@cv/lib/dates';
import { nowIso } from '@cv/lib/ids';
import { toast } from '@cv/store/toast';

import { deleteVoiceNote, listVoiceNotes, queueTranscription, updateTranscript } from '../queries';
import { VoiceNotePlayer } from './VoiceNotePlayer';

const STATUS: Record<VoiceNote['transcriptStatus'], string> = {
  none: 'Not transcribed',
  pending: 'Transcribing when online…',
  done: '',
  failed: 'Could not transcribe',
};

function NoteCard({ n, visitId }: { n: VoiceNote; visitId: string }) {
  const db = useDb();
  const router = useRouter();
  const profile = useCurrentProfile();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(n.transcript ?? '');
  const [summary, setSummary] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const safe = () =>
    redactForAI(n.transcript ?? '', { name: profile?.name ?? '', phone: profile?.phone });

  const summarise = async () => {
    setBusy(true);
    try {
      const r = await sendOnce({
        messages: [{ role: 'user', text: safe() }],
        round: 0,
        today: todayIso(),
        context: null,
        stream: false,
        task: 'summarise_note',
      });
      setSummary(r.text.trim());
    } catch {
      toast.error('Could not summarise. Are you online?');
    } finally {
      setBusy(false);
    }
  };

  const addToNotes = async () => {
    if (!summary) return;
    const v = await db.select().from(visits).where(eq(visits.id, visitId)).get();
    await db
      .update(visits)
      .set({
        notes: [v?.notes, `Voice note summary:\n${summary}`].filter(Boolean).join('\n\n'),
        updatedAt: nowIso(),
      })
      .where(eq(visits.id, visitId));
    await reindexVisit(db, visitId);
    toast.success('Added to the visit notes');
  };

  return (
    <Card className="gap-2">
      <Text className="text-base font-semibold text-neutral-900 dark:text-neutral-50">
        {n.title || 'Voice note'} · {formatDisplayDate(n.createdAt.slice(0, 10))}
      </Text>
      <VoiceNotePlayer filePath={n.filePath} durationSec={n.durationSec} />
      {STATUS[n.transcriptStatus] ? (
        <Text className="text-sm text-neutral-500">
          {STATUS[n.transcriptStatus]}
          {n.transcriptError ? ` (${n.transcriptError})` : ''}
        </Text>
      ) : null}
      {n.transcriptStatus === 'none' || n.transcriptStatus === 'failed' ? (
        <Button
          title="Transcribe (AI)"
          variant="secondary"
          onPress={() =>
            void queueTranscription(db, n.id).then(() => useAiRunState.getState().bump())
          }
        />
      ) : null}
      {n.transcript !== null ? (
        editing ? (
          <>
            <Input multiline value={text} onChangeText={setText} accessibilityLabel="Transcript" />
            <Button
              title="Save transcript"
              onPress={() => void updateTranscript(db, n.id, text).then(() => setEditing(false))}
            />
          </>
        ) : (
          <>
            <Text selectable className="text-base text-neutral-800 dark:text-neutral-200">
              {n.transcript || '(empty)'}
            </Text>
            <View className="flex-row flex-wrap gap-2">
              <Button title="Edit" variant="ghost" onPress={() => setEditing(true)} />
              <Button
                title="Summarise (AI)"
                variant="secondary"
                loading={busy}
                onPress={() => void summarise()}
              />
              <Button
                title="Find medicines / follow-up (AI)"
                variant="secondary"
                onPress={() => router.push({ pathname: '/carevault/voice/review', params: { noteId: n.id } })}
              />
            </View>
          </>
        )
      ) : null}
      {summary ? (
        <View className="gap-2 rounded-field bg-neutral-100 p-3 dark:bg-neutral-800">
          <Text className="text-base text-neutral-800 dark:text-neutral-100">{summary}</Text>
          <Button
            title="Add to visit notes"
            variant="secondary"
            onPress={() => void addToNotes()}
          />
        </View>
      ) : null}
      <Button
        title="Delete voice note"
        variant="ghost"
        onPress={async () => {
          if (
            await confirmAsync(
              'Delete this voice note?',
              'The recording and its transcript will be removed.',
              'Delete',
              true,
            )
          )
            await deleteVoiceNote(db, n.id);
        }}
      />
    </Card>
  );
}

export function VoiceNotesSection({ visitId }: { visitId: string }) {
  const router = useRouter();
  const notes = useDbQuery((d) => listVoiceNotes(d, visitId), [visitId]);
  const list = notes.data ?? [];
  return (
    <View className="gap-1.5">
      <Text
        accessibilityRole="header"
        className="text-lg font-semibold text-neutral-900 dark:text-neutral-50"
      >
        Voice notes
      </Text>
      {list.map((n) => (
        <NoteCard key={n.id} n={n} visitId={visitId} />
      ))}
      <Button
        title="Add voice note"
        icon={Mic}
        variant="secondary"
        onPress={() => router.push({ pathname: '/carevault/voice/new', params: { visitId } })}
      />
    </View>
  );
}
