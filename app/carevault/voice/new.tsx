import {
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import { useKeepAwake } from 'expo-keep-awake';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Mic, Pause, Play, Square } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { Button, Input, Screen } from '@cv/components/ui';
import { useDb } from '@cv/db/DbProvider';
import { useCurrentProfile } from '@cv/features/profiles/hooks';
import { getSetting, setSetting } from '@cv/features/settings/queries';
import { useAiRunState } from '@cv/features/ai/runState';
import { saveVoiceNote, todaysVisit } from '@cv/features/voice/queries';
import { clock, levelFrom, MAX_SECONDS, VOICE_RECORDING } from '@cv/features/voice/recording';
import { confirmAsync } from '@cv/lib/confirm';
import { toast } from '@cv/store/toast';

export default function RecordVoiceNote() {
  useKeepAwake();
  const { visitId } = useLocalSearchParams<{ visitId?: string }>();
  const db = useDb();
  const router = useRouter();
  const profile = useCurrentProfile();
  const recorder = useAudioRecorder(VOICE_RECORDING);
  const st = useAudioRecorderState(recorder, 200);
  const [started, setStarted] = useState(false);
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);
  const secs = Math.floor((st.durationMillis ?? 0) / 1000);

  const start = async () => {
    if ((await getSetting(db, 'voice_recording_notice_seen')) !== 'true') {
      const ok = await confirmAsync(
        'Before you record',
        'Ask your doctor before recording the consultation.',
        'I asked, record',
      );
      if (!ok) return;
      await setSetting(db, 'voice_recording_notice_seen', 'true');
    }
    const perm = await requestRecordingPermissionsAsync();
    if (!perm.granted) return toast.error('Allow the microphone to record.');
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync();
    recorder.record();
    setStarted(true);
  };

  const stop = async () => {
    if (!profile) return;
    setSaving(true);
    try {
      await recorder.stop();
      const uri = recorder.uri;
      if (!uri) throw new Error('no_file');
      let target = visitId ?? null;
      if (!target) {
        const v = await todaysVisit(db, profile.id);
        target = v.id;
        if (v.created) toast.info('Saved to a new visit for today.');
      }
      await saveVoiceNote(db, {
        srcUri: uri,
        profileId: profile.id,
        visitId: target,
        durationSec: secs,
        title: title.trim() || null,
      });
      useAiRunState.getState().bump();
      toast.success('Voice note saved');
      router.replace(`/carevault/visit/${target}`);
    } catch {
      toast.error('Could not save the recording.');
      setSaving(false);
    }
  };

  // Hard stop at 10 minutes (checked once a second while recording).
  const stopRef = useRef(stop);
  useEffect(() => {
    stopRef.current = stop;
  });
  useEffect(() => {
    if (!started) return;
    const id = setInterval(() => {
      if (recorder.currentTime >= MAX_SECONDS) void stopRef.current();
    }, 1000);
    return () => clearInterval(id);
  }, [started, recorder]);

  const level = levelFrom(st.metering);

  return (
    <Screen noTopInset>
      <Text
        className="text-center text-6xl font-bold text-neutral-900 dark:text-neutral-50"
        accessibilityLabel={`Recorded ${clock(secs)}`}
      >
        {clock(secs)}
      </Text>
      <Text className="text-center text-sm text-neutral-500">
        Up to 10 minutes. Works without internet.
      </Text>
      <View
        className="h-4 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-700"
        accessibilityLabel="Sound level"
      >
        <View className="h-4 bg-accent" style={{ width: `${Math.round(level * 100)}%` }} />
      </View>

      {!started ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Start recording"
          onPress={() => void start()}
          className="h-28 w-28 items-center justify-center self-center rounded-full bg-red-600 active:bg-red-700"
        >
          <Mic size={48} color="#FFFFFF" />
        </Pressable>
      ) : (
        <View className="flex-row justify-center gap-6">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={st.isRecording ? 'Pause' : 'Resume'}
            onPress={() => (st.isRecording ? recorder.pause() : recorder.record())}
            className="h-20 w-20 items-center justify-center rounded-full bg-neutral-700"
          >
            {st.isRecording ? (
              <Pause size={34} color="#FFFFFF" />
            ) : (
              <Play size={34} color="#FFFFFF" />
            )}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Stop and save"
            disabled={saving}
            onPress={() => void stop()}
            className="h-20 w-20 items-center justify-center rounded-full bg-red-600"
          >
            <Square size={30} color="#FFFFFF" />
          </Pressable>
        </View>
      )}
      <Input
        label="Title (optional)"
        placeholder="e.g. Advice from Dr. Suresh"
        value={title}
        onChangeText={setTitle}
      />
      {started ? (
        <Button
          title={saving ? 'Saving…' : 'Stop and save'}
          fullWidth
          loading={saving}
          onPress={() => void stop()}
        />
      ) : null}
    </Screen>
  );
}
