import { useRouter } from 'expo-router';
import { ShieldCheck } from 'lucide-react-native';
import { View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { Button, Screen, useThemeColors } from '@cv/components/ui';
import { strings } from '@cv/lib/strings';

export default function Welcome() {
  const router = useRouter();
  const colors = useThemeColors();
  return (
    <Screen scroll={false}>
      <View className="flex-1 items-center justify-center gap-5">
        <View className="h-28 w-28 items-center justify-center rounded-full bg-accent-soft dark:bg-neutral-800">
          <ShieldCheck size={56} color={colors.accent} />
        </View>
        <Text className="text-center text-3xl font-bold text-neutral-900 dark:text-neutral-50">
          {strings.app.name}
        </Text>
        <Text className="text-center text-lg text-neutral-600 dark:text-neutral-400">
          {strings.app.tagline}
        </Text>
        <Text className="text-center text-base text-neutral-500 dark:text-neutral-500">
          {strings.onboarding.privacyNote}
        </Text>
      </View>
      <View className="pb-6">
        <Button
          title={strings.onboarding.getStarted}
          fullWidth
          onPress={() => router.push('/carevault/(onboarding)/profile')}
        />
        <Button
          title="Restore from cloud backup"
          variant="ghost"
          fullWidth
          onPress={() => router.push('/carevault/(onboarding)/restore')}
        />
      </View>
    </Screen>
  );
}
