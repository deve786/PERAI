import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { Pause, Play, RotateCcw, RotateCw } from 'lucide-react-native';
import { useRef } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { fileFromRelative } from '@cv/lib/files';

import { clock } from '../recording';

/** Play / pause, jump ±10 s, tap the bar to seek, 1× / 1.5× speed. */
export function VoiceNotePlayer({
  filePath,
  durationSec,
}: {
  filePath: string;
  durationSec: number;
}) {
  const player = useAudioPlayer({ uri: fileFromRelative(filePath).uri });
  const barWidth = useRef(0);
  const st = useAudioPlayerStatus(player);
  const total = st.duration || durationSec;
  const pos = st.currentTime || 0;
  const pct = total ? Math.min(1, pos / total) : 0;
  const fast = player.playbackRate > 1.01;

  return (
    <View className="gap-2">
      <Pressable
        accessibilityRole="adjustable"
        accessibilityLabel={`Position ${clock(pos)} of ${clock(total)}`}
        onLayout={(e) => {
          barWidth.current = e.nativeEvent.layout.width;
        }}
        onPress={(e) => {
          if (barWidth.current && total)
            void player.seekTo((e.nativeEvent.locationX / barWidth.current) * total);
        }}
        className="h-3 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-700"
      >
        <View className="h-3 bg-accent" style={{ width: `${pct * 100}%` }} />
      </Pressable>
      <View className="flex-row items-center gap-2">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back 10 seconds"
          onPress={() => void player.seekTo(Math.max(0, pos - 10))}
          className="h-12 w-12 items-center justify-center"
        >
          <RotateCcw size={22} color="#6B7280" />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={st.playing ? 'Pause' : 'Play'}
          onPress={() => {
            if (st.playing) player.pause();
            else {
              if (total && pos >= total - 0.2) void player.seekTo(0);
              player.play();
            }
          }}
          className="h-14 w-14 items-center justify-center rounded-full bg-accent"
        >
          {st.playing ? <Pause size={26} color="#FFFFFF" /> : <Play size={26} color="#FFFFFF" />}
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Forward 10 seconds"
          onPress={() => void player.seekTo(Math.min(total, pos + 10))}
          className="h-12 w-12 items-center justify-center"
        >
          <RotateCw size={22} color="#6B7280" />
        </Pressable>
        <Text className="flex-1 text-base text-neutral-700 dark:text-neutral-300">
          {clock(pos)} / {clock(total)}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={fast ? 'Normal speed' : 'Play faster'}
          onPress={() => player.setPlaybackRate(fast ? 1 : 1.5)}
          className="h-12 min-w-14 items-center justify-center rounded-full border border-neutral-300 px-3 dark:border-neutral-700"
        >
          <Text className="text-base font-semibold text-neutral-800 dark:text-neutral-100">
            {fast ? '1.5×' : '1×'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}
