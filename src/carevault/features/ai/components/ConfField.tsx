import { View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { Input } from '@cv/components/ui';

/** Confidence colour: green ≥ 0.85, amber 0.6–0.85, red < 0.6 or empty. */
export function confColor(conf: number | null, empty: boolean): string {
  if (conf === null) return 'transparent';
  if (empty || conf < 0.6) return '#DC2626';
  if (conf < 0.85) return '#F59E0B';
  return '#16A34A';
}

export const needsAttention = (conf: number | null, empty: boolean): boolean =>
  conf !== null && (empty || conf < 0.85);

interface Props {
  label: string;
  value: string;
  confidence: number | null;
  onChangeText: (t: string) => void;
  keyboardType?: 'default' | 'number-pad' | 'decimal-pad';
  multiline?: boolean;
}

/** Input with a coloured edge showing how sure the AI was. */
export function ConfField({
  label,
  value,
  confidence,
  onChangeText,
  keyboardType,
  multiline,
}: Props) {
  const color = confColor(confidence, !value.trim());
  return (
    <View className="flex-row gap-2">
      <View className="w-1.5 rounded-full" style={{ backgroundColor: color }} />
      <View className="flex-1 gap-0.5">
        <Input
          label={label}
          value={value}
          onChangeText={onChangeText}
          keyboardType={keyboardType}
          multiline={multiline}
        />
        {needsAttention(confidence, !value.trim()) ? (
          <Text className="text-xs text-amber-700 dark:text-amber-400">
            {value.trim()
              ? 'Not sure about this — please check.'
              : 'Not found — add it if it is on the paper.'}
          </Text>
        ) : null}
      </View>
    </View>
  );
}
