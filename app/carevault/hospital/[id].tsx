import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { GitMerge, Pencil, Phone, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { Linking, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { Button, Card, PickerSheet, Screen } from '@cv/components/ui';
import { useDb } from '@cv/db/DbProvider';
import { useDbQuery } from '@cv/db/useDbQuery';
import { listDoctors } from '@cv/features/doctors/queries';
import { HospitalFormSheet } from '@cv/features/hospitals/components/HospitalFormSheet';
import {
  deleteHospital,
  getHospital,
  listHospitals,
  mergeHospitals,
} from '@cv/features/hospitals/queries';
import { VisitRow } from '@cv/features/visits/components/VisitRow';
import { listVisits } from '@cv/features/visits/queries';
import { confirmAsync } from '@cv/lib/confirm';
import { formatRupees } from '@cv/lib/money';
import { strings } from '@cv/lib/strings';
import { useAppStore } from '@cv/store/app';
import { toast } from '@cv/store/toast';

export default function HospitalDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const db = useDb();
  const profileId = useAppStore((s) => s.currentProfileId);
  const [editing, setEditing] = useState(false);
  const [merging, setMerging] = useState(false);

  const hospital = useDbQuery((d) => getHospital(d, id), [id]);
  const visits = useDbQuery((d) => listVisits(d, { hospitalId: id, profileId }), [id, profileId]);
  const doctors = useDbQuery((d) => listDoctors(d, { hospitalId: id, profileId }), [id, profileId]);
  const others = useDbQuery((d) => listHospitals(d), []);
  const h = hospital.data;

  const remove = async () => {
    if (!h) return;
    const result = await deleteHospital(db, h.id);
    if (!result.ok) {
      toast.error(strings.directory.deleteBlocked(result.visitCount));
      return;
    }
    toast.success('Hospital deleted');
    router.back();
  };

  const confirmMerge = async (intoId: string) => {
    setMerging(false);
    const target = others.data?.find((o) => o.id === intoId);
    if (!h || !target) return;
    if (
      await confirmAsync(
        strings.directory.merge,
        strings.directory.mergeBody(h.name, target.name),
        strings.directory.merge,
        true,
      )
    ) {
      await mergeHospitals(db, h.id, intoId);
      toast.success('Merged');
      router.back();
    }
  };

  return (
    <Screen noTopInset>
      <Stack.Screen options={{ title: h?.name ?? 'Hospital' }} />
      {h ? (
        <>
          <Card className="gap-1.5">
            <Text className="text-xl font-semibold text-neutral-900 dark:text-neutral-50">
              {h.name}
            </Text>
            {h.place ? (
              <Text className="text-base text-neutral-600 dark:text-neutral-400">{h.place}</Text>
            ) : null}
            {h.opTimings ? (
              <Text className="text-base text-neutral-600 dark:text-neutral-400">
                OP: {h.opTimings}
              </Text>
            ) : null}
            {h.opFee ? (
              <Text className="text-base text-neutral-600 dark:text-neutral-400">
                OP fee {formatRupees(h.opFee)}
              </Text>
            ) : null}
            {h.notes ? (
              <Text className="text-base text-neutral-700 dark:text-neutral-300">{h.notes}</Text>
            ) : null}
          </Card>

          <View className="flex-row flex-wrap gap-2">
            {h.phone ? (
              <Button
                title="Call"
                icon={Phone}
                onPress={() => void Linking.openURL(`tel:${h.phone}`)}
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
                  await confirmAsync(
                    strings.directory.deleteConfirm,
                    h.name,
                    strings.common.delete,
                    true,
                  )
                )
                  await remove();
              }}
            />
          </View>

          {(doctors.data ?? []).length > 0 ? (
            <View className="gap-2">
              <Text className="text-lg font-semibold text-neutral-900 dark:text-neutral-50">
                {strings.directory.doctors}
              </Text>
              {doctors.data?.map((d) => (
                <Card
                  key={d.id}
                  onPress={() => router.push(`/carevault/doctor/${d.id}`)}
                  accessibilityLabel={d.name}
                >
                  <Text className="text-base font-medium text-neutral-900 dark:text-neutral-50">
                    {d.name}
                  </Text>
                  {d.department ? (
                    <Text className="text-sm text-neutral-600 dark:text-neutral-400">
                      {d.department}
                    </Text>
                  ) : null}
                </Card>
              ))}
            </View>
          ) : null}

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

          <HospitalFormSheet visible={editing} onClose={() => setEditing(false)} hospital={h} />
          <PickerSheet
            visible={merging}
            onClose={() => setMerging(false)}
            title={strings.directory.mergeTitle}
            options={(others.data ?? [])
              .filter((o) => o.id !== h.id)
              .map((o) => ({ id: o.id, label: o.name, sublabel: o.place ?? undefined }))}
            onPick={(pick) => void confirmMerge(pick)}
            emptyText="No other hospitals to merge with."
          />
        </>
      ) : null}
    </Screen>
  );
}
