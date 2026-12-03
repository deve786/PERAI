import { Sparkles } from 'lucide-react-native';
import { View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { Button } from '@cv/components/ui';
import { strings } from '@cv/lib/strings';

import { aiBackendConfigured } from '../config';
import { useAiSettings } from '../useAiSettings';

/** One-time offer shown after the first scan; never turns anything on by itself. */
export function AiOfferCard() {
  const ai = useAiSettings();
  if (!ai.loaded || ai.enabled || ai.offerSeen || !aiBackendConfigured()) return null;
  return (
    <View className="gap-3 rounded-card border border-accent bg-accent-soft p-4 dark:bg-neutral-900">
      <View className="flex-row items-center gap-2">
        <Sparkles size={22} color="#3E7A5A" />
        <Text className="text-lg font-semibold text-neutral-900 dark:text-neutral-50">
          {strings.ai.offerTitle}
        </Text>
      </View>
      <Text className="text-base text-neutral-700 dark:text-neutral-300">
        {strings.ai.offerBody}
      </Text>
      <View className="flex-row gap-3">
        <View className="flex-1">
          <Button
            title={strings.ai.offerYes}
            fullWidth
            onPress={() => void ai.setEnabled(true).then(ai.markOfferSeen)}
          />
        </View>
        <View className="flex-1">
          <Button
            title={strings.ai.offerNo}
            variant="secondary"
            fullWidth
            onPress={() => void ai.markOfferSeen()}
          />
        </View>
      </View>
    </View>
  );
}
