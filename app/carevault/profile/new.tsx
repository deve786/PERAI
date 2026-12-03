import { Stack, useRouter } from 'expo-router';

import { useDb } from '@cv/db/DbProvider';
import { ProfileForm } from '@cv/features/profiles/components/ProfileForm';
import { createProfile } from '@cv/features/profiles/queries';
import { PROFILE_COLORS } from '@cv/features/profiles/schema';
import { useProfiles } from '@cv/features/profiles/hooks';
import { toast } from '@cv/store/toast';

export default function NewProfile() {
  const db = useDb();
  const router = useRouter();
  const existing = useProfiles();

  return (
    <>
      <Stack.Screen options={{ title: 'Add family member' }} />
      <ProfileForm
        submitLabel="Add profile"
        defaultValues={{
          relation: 'spouse',
          color: PROFILE_COLORS[existing.length % PROFILE_COLORS.length],
        }}
        onSubmit={async (values) => {
          await createProfile(db, values);
          toast.success(`${values.name} added`);
          router.back();
        }}
      />
    </>
  );
}
