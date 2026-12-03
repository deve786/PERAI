import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text } from '@cv/components/ui/Text';

import { Button, Screen } from '@cv/components/ui';
import { useDb } from '@cv/db/DbProvider';
import { useCurrentProfile } from '@cv/features/profiles/hooks';
import { rescheduleDoseNotifications } from '@cv/features/medicines/doseNotifications';
import { MedicineEditor } from '@cv/features/medicines/components/MedicineEditor';
import { checkDraft, type MedicineDraft } from '@cv/features/medicines/model';
import {
  deleteMedicine,
  editDraft,
  getMedicine,
  saveMedicineDraft,
} from '@cv/features/medicines/queries';
import { confirmAsync } from '@cv/lib/confirm';
import { strings } from '@cv/lib/strings';
import { toast } from '@cv/store/toast';

export default function EditMedicine() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useDb();
  const router = useRouter();
  const profile = useCurrentProfile();
  const [draft, setDraft] = useState<MedicineDraft | null>(null);

  useEffect(() => {
    void editDraft(db, id).then(setDraft);
  }, [db, id]);

  if (!draft) return null;

  const save = async () => {
    const { errors } = checkDraft(draft);
    if (errors.length) return toast.error(errors[0]);
    const row = await getMedicine(db, id);
    await saveMedicineDraft(db, row?.profileId ?? profile?.id ?? '', draft);
    await rescheduleDoseNotifications(db);
    toast.success('Saved');
    router.back();
  };

  return (
    <Screen noTopInset footer={<Button title="Save" fullWidth onPress={() => void save()} />}>
      <MedicineEditor draft={draft} onChange={setDraft} />
      <Button
        title="Delete this medicine"
        variant="danger"
        onPress={async () => {
          if (!(await confirmAsync('Delete medicine?', 'Its reminders will stop.', 'Delete', true)))
            return;
          await deleteMedicine(db, id);
          await rescheduleDoseNotifications(db);
          router.back();
        }}
      />
      <Text className="text-center text-sm text-neutral-500">{strings.ai.disclaimer}</Text>
    </Screen>
  );
}
