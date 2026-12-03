import { zodResolver } from '@hookform/resolvers/zod';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';

import { useDb } from '@cv/db/DbProvider';
import { useCurrentProfile } from '@cv/features/profiles/hooks';
import { VisitForm } from '@cv/features/visits/components/VisitForm';
import { getVisitDetail } from '@cv/features/visits/detailQueries';
import { enqueueVisitDocuments } from '@cv/features/ai/queries';
import { useAiRunState } from '@cv/features/ai/runState';
import { saveVisit } from '@cv/features/visits/saveVisit';
import { emptyVisitForm, visitFormSchema, type VisitFormValues } from '@cv/features/visits/schema';
import { strings } from '@cv/lib/strings';
import { toast } from '@cv/store/toast';

export default function NewVisit() {
  const db = useDb();
  const router = useRouter();
  const profile = useCurrentProfile();
  const { fromVisit } = useLocalSearchParams<{ fromVisit?: string }>();

  const form = useForm<VisitFormValues>({
    resolver: zodResolver(visitFormSchema),
    defaultValues: emptyVisitForm(profile?.id ?? ''),
  });

  // The current profile may load after the form is created; keep profileId in sync.
  useEffect(() => {
    if (profile?.id && !form.getValues('profileId')) form.setValue('profileId', profile.id);
  }, [profile?.id, form]);

  // "Mark follow-up done": start from the earlier visit's hospital / doctor / OP number.
  useEffect(() => {
    if (!fromVisit) return;
    let cancelled = false;
    void getVisitDetail(db, fromVisit).then((d) => {
      if (cancelled || !d) return;
      form.reset({
        ...emptyVisitForm(d.visit.profileId),
        hospitalId: d.visit.hospitalId,
        doctorId: d.visit.doctorId,
        opNumber: d.visit.opNumber ?? '',
        department: d.visit.department ?? '',
        visitType: 'follow_up',
        parentVisitId: d.visit.id,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [db, fromVisit, form]);

  return (
    <VisitForm
      form={form}
      submitLabel={strings.common.save}
      onSubmit={async (values) => {
        try {
          const id = await saveVisit(db, values);
          await enqueueVisitDocuments(db, id).then(() => useAiRunState.getState().bump());
          toast.success('Visit saved');
          router.replace(`/carevault/visit/${id}`);
        } catch (e) {
          console.error('saveVisit failed', e);
          toast.error(`${strings.errors.generic}${e instanceof Error ? ` (${e.message})` : ''}`);
        }
      }}
    />
  );
}
