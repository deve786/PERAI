import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Trash2 } from 'lucide-react-native';
import { View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { Button } from '@cv/components/ui';
import { useDb } from '@cv/db/DbProvider';
import { useDbQuery } from '@cv/db/useDbQuery';
import { ProfileForm } from '@cv/features/profiles/components/ProfileForm';
import { deleteProfile, listProfiles, updateProfile } from '@cv/features/profiles/queries';
import { listVisits } from '@cv/features/visits/queries';
import { confirmAsync } from '@cv/lib/confirm';
import { useAppStore } from '@cv/store/app';
import { toast } from '@cv/store/toast';

export default function EditProfile() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useDb();
  const router = useRouter();
  const profiles = useDbQuery((d) => listProfiles(d), []);
  const profile = profiles.data?.find((p) => p.id === id);

  if (!profile) return null;

  const remove = async () => {
    const visitCount = (await listVisits(db, { profileId: profile.id })).length;
    if (visitCount > 0) {
      toast.error(
        `${profile.name} has ${visitCount} visit${visitCount === 1 ? '' : 's'}. Delete those first.`,
      );
      return;
    }
    if (
      !(await confirmAsync(
        `Remove ${profile.name}?`,
        'This profile will be deleted.',
        'Remove',
        true,
      ))
    )
      return;
    if (await deleteProfile(db, profile.id)) {
      const app = useAppStore.getState();
      if (app.currentProfileId === profile.id) app.setCurrentProfileId(null);
      toast.success('Profile removed');
      router.back();
    }
  };

  return (
    <View className="flex-1">
      <Stack.Screen options={{ title: profile.name }} />
      <ProfileForm
        submitLabel="Save"
        lockRelation={profile.relation === 'self'}
        defaultValues={{
          name: profile.name,
          relation: profile.relation,
          dob: profile.dob,
          bloodGroup: profile.bloodGroup,
          allergies: profile.allergies ?? '',
          chronicConditions: profile.chronicConditions ?? '',
          color: profile.color,
        }}
        onSubmit={async (values) => {
          await updateProfile(db, profile.id, values);
          toast.success('Profile saved');
          router.back();
        }}
      />
      {profile.isDefault ? (
        <Text className="px-4 pb-2 text-center text-sm text-neutral-500">
          This is your main profile and cannot be removed.
        </Text>
      ) : (
        <View className="px-4 pb-4">
          <Button
            title="Remove profile"
            icon={Trash2}
            variant="ghost"
            onPress={() => void remove()}
          />
        </View>
      )}
    </View>
  );
}
