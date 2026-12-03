import { zodResolver } from '@hookform/resolvers/zod';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';

import { useDb } from '@cv/db/DbProvider';
import { VisitForm } from '@cv/features/visits/components/VisitForm';
import { enqueueVisitDocuments } from '@cv/features/ai/queries';
import { useAiRunState } from '@cv/features/ai/runState';
import { getVisitFormValues, saveVisit } from '@cv/features/visits/saveVisit';
import { emptyVisitForm, visitFormSchema, type VisitFormValues } from '@cv/features/visits/schema';
import { strings } from '@cv/lib/strings';
import { toast } from '@cv/store/toast';

export default function EditVisit() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useDb();
  const router = useRouter();
  const [loaded, setLoaded] = useState(false);

  const form = useForm<VisitFormValues>({
    resolver: zodResolver(visitFormSchema),
    defaultValues: emptyVisitForm(''),
  });

  useEffect(() => {
    let cancelled = false;
    void getVisitFormValues(db, id).then((values) => {
      if (cancelled) return;
      if (values) form.reset(values);
      setLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, [db, id, form]);

  if (!loaded) return null;
  return (
    <VisitForm
      form={form}
      submitLabel={strings.common.save}
      onSubmit={async (values) => {
        try {
          await saveVisit(db, values, id);
          await enqueueVisitDocuments(db, id).then(() => useAiRunState.getState().bump());
          toast.success('Visit updated');
          router.back();
        } catch {
          toast.error(strings.errors.generic);
        }
      }}
    />
  );
}
