import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { FilePlus, MoreHorizontal, Pencil } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { Button, PickerSheet, Screen } from '@cv/components/ui';
import { useDb } from '@cv/db/DbProvider';
import { useDbQuery } from '@cv/db/useDbQuery';
import { pickPdfs, pickPhotos, takePhoto, type PickedFile } from '@cv/features/documents/pickers';
import { addDocumentsToVisit } from '@cv/features/documents/queries';
import { listLabValuesForVisit } from '@cv/features/labs/queries';
import { listMedicinesForVisit } from '@cv/features/medicines/queries';
import { DetailTabs, type TabDef } from '@cv/features/visits/components/detail/DetailTabs';
import {
  CostsTab,
  LabsTab,
  MedicinesTab,
  OverviewTab,
  PapersTab,
  VoiceTab,
} from '@cv/features/visits/components/detail/VisitTabs';
import { VisitHero } from '@cv/features/visits/components/detail/VisitHero';
import { getVisitDetail } from '@cv/features/visits/detailQueries';
import { listVisits } from '@cv/features/visits/queries';
import { restoreVisit, softDeleteVisit } from '@cv/features/visits/saveVisit';
import { useScreenSecurity } from '@cv/features/security/useScreenSecurity';
import { confirmAsync } from '@cv/lib/confirm';
import { toast } from '@cv/store/toast';

type TabId = 'overview' | 'papers' | 'medicines' | 'labs' | 'voice' | 'costs';

export default function VisitDetail() {
  useScreenSecurity();
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const db = useDb();
  const [adding, setAdding] = useState(false);
  const [more, setMore] = useState(false);
  const [tab, setTab] = useState<TabId>('overview');

  const detail = useDbQuery((d) => getVisitDetail(d, id), [id]);
  const d = detail.data;
  const related = useDbQuery(
    async (database) => {
      if (!d) return [];
      const [byHospital, byDoctor] = await Promise.all([
        d.visit.hospitalId
          ? listVisits(database, {
              hospitalId: d.visit.hospitalId,
              profileId: d.visit.profileId,
              limit: 6,
            })
          : [],
        d.visit.doctorId
          ? listVisits(database, {
              doctorId: d.visit.doctorId,
              profileId: d.visit.profileId,
              limit: 6,
            })
          : [],
      ]);
      const seen = new Set<string>([id]);
      return [...byHospital, ...byDoctor]
        .filter((v) => !seen.has(v.id) && !!seen.add(v.id))
        .slice(0, 5);
    },
    [d?.visit.hospitalId, d?.visit.doctorId, d?.visit.profileId, id],
  );

  const counts = useDbQuery(
    async (database) => ({
      meds: (await listMedicinesForVisit(database, id)).length,
      labs: (await listLabValuesForVisit(database, id)).length,
    }),
    [id],
  );

  if (!d) {
    return (
      <Screen noTopInset>
        <Stack.Screen options={{ title: 'Visit' }} />
        {detail.loading ? null : (
          <Text className="text-base text-neutral-500">This visit no longer exists.</Text>
        )}
      </Screen>
    );
  }

  const v = d.visit;
  const tabs: TabDef<TabId>[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'papers', label: 'Papers', count: d.documents.length },
    { id: 'medicines', label: 'Medicines', count: counts.data?.meds ?? 0 },
    { id: 'labs', label: 'Labs', count: counts.data?.labs ?? 0 },
    { id: 'voice', label: 'Voice' },
    { id: 'costs', label: 'Costs', count: d.expenses.length },
  ];

  const addFiles = async (files: PickedFile[]) => {
    if (files.length === 0) return;
    try {
      await addDocumentsToVisit(db, v.id, v.profileId, files);
      toast.success(`${files.length} document${files.length > 1 ? 's' : ''} added`);
    } catch {
      toast.error('Could not add documents');
    }
  };

  const remove = async () => {
    if (
      !(await confirmAsync(
        'Delete this visit?',
        'Its documents and expenses will be removed too.',
        'Delete',
        true,
      ))
    )
      return;
    await softDeleteVisit(db, v.id);
    router.back();
    toast.withAction('Visit deleted', 'Undo', () => void restoreVisit(db, v.id));
  };

  return (
    <Screen noTopInset>
      <Stack.Screen options={{ title: d.hospital?.name ?? 'Visit' }} />

      <VisitHero visit={v} hospital={d.hospital} doctor={d.doctor} />

      <View className="flex-row gap-2">
        <View className="flex-1">
          <Button
            title="Edit"
            icon={Pencil}
            variant="secondary"
            fullWidth
            onPress={() => router.push(`/carevault/visit/${v.id}/edit`)}
          />
        </View>
        <View className="flex-1">
          <Button
            title="Add papers"
            icon={FilePlus}
            variant="secondary"
            fullWidth
            onPress={() => setAdding(true)}
          />
        </View>
        <View className="flex-1">
          <Button
            title="More"
            icon={MoreHorizontal}
            variant="secondary"
            fullWidth
            onPress={() => setMore(true)}
          />
        </View>
      </View>

      <DetailTabs tabs={tabs} active={tab} onChange={setTab} />

      {tab === 'overview' ? <OverviewTab d={d} related={related.data ?? []} /> : null}
      {tab === 'papers' ? <PapersTab d={d} onAdd={() => setAdding(true)} /> : null}
      {tab === 'medicines' ? <MedicinesTab visitId={v.id} profileId={v.profileId} onChanged={counts.refresh} /> : null}
      {tab === 'labs' ? <LabsTab visitId={v.id} visitDate={v.visitDate} /> : null}
      {tab === 'voice' ? <VoiceTab visitId={v.id} /> : null}
      {tab === 'costs' ? (
        <CostsTab d={d} onEdit={() => router.push(`/carevault/visit/${v.id}/edit`)} />
      ) : null}

      <PickerSheet
        visible={more}
        onClose={() => setMore(false)}
        title="More"
        options={[
          { id: 'summary', label: 'Summary for a doctor' },
          { id: 'delete', label: 'Delete this visit' },
        ]}
        onPick={(choice) => {
          setMore(false);
          if (choice === 'summary')
            router.push({ pathname: '/carevault/summary', params: { visitId: v.id } });
          else void remove();
        }}
      />

      <PickerSheet
        visible={adding}
        onClose={() => setAdding(false)}
        title="Add documents"
        options={[
          { id: 'camera', label: 'Take a photo' },
          { id: 'photo', label: 'Choose photos' },
          { id: 'pdf', label: 'Choose PDF' },
        ]}
        onPick={async (choice) => {
          setAdding(false);
          if (choice === 'camera') {
            const p = await takePhoto();
            await addFiles(p ? [p] : []);
          } else if (choice === 'photo') await addFiles(await pickPhotos());
          else await addFiles(await pickPdfs());
        }}
      />
    </Screen>
  );
}
