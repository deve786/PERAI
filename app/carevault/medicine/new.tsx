import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';

import { Button, Screen } from '@cv/components/ui';
import { useDb } from '@cv/db/DbProvider';
import { useCurrentProfile } from '@cv/features/profiles/hooks';
import { rescheduleDoseNotifications } from '@cv/features/medicines/doseNotifications';
import { MedicineEditor } from '@cv/features/medicines/components/MedicineEditor';
import { checkDraft, emptyDraft, type MedicineDraft } from '@cv/features/medicines/model';
import { saveMedicineDraft } from '@cv/features/medicines/queries';
import { toast } from '@cv/store/toast';
import { Text } from '@cv/components/ui/Text';
import { strings } from '@cv/lib/strings';

export default function NewMedicine() {
  const db = useDb();
  const router = useRouter();
  const { visitId } = useLocalSearchParams<{ visitId?: string }>();
  const profile = useCurrentProfile();
  const [draft, setDraft] = useState<MedicineDraft>(emptyDraft());
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!profile) return;
    const { errors } = checkDraft(draft);
    if (errors.length) {
      toast.error(errors[0]);
      return;
    }
    setBusy(true);
    try {
      await saveMedicineDraft(db, profile.id, draft, { visitId: visitId ?? null });
      await rescheduleDoseNotifications(db);
      toast.success('Medicine added');
      router.back();
    } catch {
      toast.error(strings.errors.generic);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      noTopInset
      footer={<Button title="Save" fullWidth loading={busy} onPress={() => void save()} />}
    >
      <MedicineEditor draft={draft} onChange={setDraft} />
      <Text className="text-center text-sm text-neutral-500">{strings.ai.disclaimer}</Text>
    </Screen>
  );
}
