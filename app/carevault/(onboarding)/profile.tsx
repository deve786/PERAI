import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { Text } from '@cv/components/ui/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ProfileForm } from '@cv/features/profiles/components/ProfileForm';
import { useOnboardingStore } from '@cv/features/security/onboardingStore';
import { strings } from '@cv/lib/strings';

export default function CreateProfile() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const existing = useOnboardingStore((s) => s.profile);
  const setProfile = useOnboardingStore((s) => s.setProfile);

  return (
    <View className="flex-1 bg-white dark:bg-neutral-950" style={{ paddingTop: insets.top }}>
      <View className="px-4 pt-4">
        <Text
          accessibilityRole="header"
          className="text-2xl font-semibold text-neutral-900 dark:text-neutral-50"
        >
          {strings.onboarding.profileTitle}
        </Text>
        <Text className="mt-1 text-base text-neutral-600 dark:text-neutral-400">
          {strings.onboarding.profileSubtitle}
        </Text>
      </View>
      <ProfileForm
        lockRelation
        submitLabel={strings.onboarding.next}
        defaultValues={existing ?? undefined}
        onSubmit={(values) => {
          setProfile({ ...values, relation: 'self' });
          router.push('/carevault/(onboarding)/pin');
        }}
      />
    </View>
  );
}
