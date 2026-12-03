import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { GitMerge, Pencil, Phone, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { Linking, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { Button, Card, PickerSheet, Screen } from '@cv/components/ui';
import { useDb } from '@cv/db/DbProvider';
import { useDbQuery } from '@cv/db/useDbQuery';
import { DoctorFormSheet } from '@cv/features/doctors/components/DoctorFormSheet';
import { deleteDoctor, getDoctor, listDoctors, mergeDoctors } from '@cv/features/doctors/queries';
import { VisitRow } from '@cv/features/visits/components/VisitRow';
import { listVisits } from '@cv/features/visits/queries';
import { confirmAsync } from '@cv/lib/confirm';
import { formatRupees } from '@cv/lib/money';
import { strings } from '@cv/lib/strings';
import { useAppStore } from '@cv/store/app';
import { toast } from '@cv/store/toast';

export default function DoctorDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const db = useDb();
  const profileId = useAppStore((s) => s.currentProfileId);
  const [editing, setEditing] = useState(false);
  const [merging, setMerging] = useState(false);

  const doctor = useDbQuery((d) => getDoctor(d, id), [id]);
  const visits = useDbQuery((d) => listVisits(d, { doctorId: id, profileId }), [id, profileId]);
  const others = useDbQuery((d) => listDoctors(d), []);
  const d = doctor.data;

  const confirmMerge = async (intoId: string) => {
    setMerging(false);
    const target = others.data?.find((o) => o.id === intoId);
    if (!d || !target) return;
    if (
      await confirmAsync(
        strings.directory.merge,
        strings.directory.mergeBody(d.name, target.name),
        strings.directory.merge,
        true,
      )
    ) {
      await mergeDoctors(db, d.id, intoId);
      toast.success('Merged');
      router.back();
    }
  };

  return (
    <Screen noTopInset>
      <Stack.Screen options={{ title: d?.name ?? 'Doctor' }} />
      {d ? (
        <>
          <Card className="gap-1.5">
            <Text className="text-xl font-semibold text-neutral-900 dark:text-neutral-50">
              {d.name}
            </Text>
            {d.department ? (
              <Text className="text-base text-neutral-600 dark:text-neutral-400">
                {d.department}
              </Text>
            ) : null}
            {d.consultDays ? (
              <Text className="text-base text-neutral-600 dark:text-neutral-400">
                {d.consultDays}
              </Text>
            ) : null}
            {d.fee ? (
              <Text className="text-base text-neutral-600 dark:text-neutral-400">
                Fee {formatRupees(d.fee)}
              </Text>
            ) : null}
            {d.notes ? (
              <Text className="text-base text-neutral-700 dark:text-neutral-300">{d.notes}</Text>
            ) : null}
          </Card>

          <View className="flex-row flex-wrap gap-2">
            {d.phone ? (
              <Button
                title="Call"
                icon={Phone}
                onPress={() => void Linking.openURL(`tel:${d.phone}`)}
              />
            ) : null}
            <Button
              title={strings.common.edit}
              icon={Pencil}
              variant="secondary"
              onPress={() => setEditing(true)}
            />
            <Button
              title={strings.directory.merge}
              icon={GitMerge}
              variant="secondary"
              onPress={() => setMerging(true)}
            />
            <Button
              title={strings.common.delete}
              icon={Trash2}
              variant="ghost"
              onPress={async () => {
                if (
                  !(await confirmAsync(
                    strings.directory.deleteConfirm,
                    d.name,
                    strings.common.delete,
                    true,
                  ))
                )
                  return;
                const result = await deleteDoctor(db, d.id);
                if (!result.ok) toast.error(strings.directory.deleteBlocked(result.visitCount));
                else {
                  toast.success('Doctor deleted');
                  router.back();
                }
              }}
            />
          </View>

          <View className="gap-2">
            <Text className="text-lg font-semibold text-neutral-900 dark:text-neutral-50">
              {strings.directory.previousVisits}
            </Text>
            {(visits.data ?? []).length === 0 ? (
              <Text className="text-base text-neutral-500">{strings.directory.noVisitsHere}</Text>
            ) : (
              visits.data?.map((v) => (
                <VisitRow key={v.id} visit={v} onPress={() => router.push(`/carevault/visit/${v.id}`)} />
              ))
            )}
          </View>

          <DoctorFormSheet visible={editing} onClose={() => setEditing(false)} doctor={d} />
          <PickerSheet
            visible={merging}
            onClose={() => setMerging(false)}
            title={strings.directory.mergeTitle}
            options={(others.data ?? [])
              .filter((o) => o.id !== d.id)
              .map((o) => ({
                id: o.id,
                label: o.name,
                sublabel: [o.department, o.hospitalName].filter(Boolean).join(' · '),
              }))}
            onPick={(pick) => void confirmMerge(pick)}
            emptyText="No other doctors to merge with."
          />
        </>
      ) : null}
    </Screen>
  );
}
