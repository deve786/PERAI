import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { AmountInput, Button, Chip, Input, Sheet } from '@cv/components/ui';
import { useDb } from '@cv/db/DbProvider';
import type { Doctor } from '@cv/db/schema';
import { useDbQuery } from '@cv/db/useDbQuery';
import { strings } from '@cv/lib/strings';
import { toast } from '@cv/store/toast';

import { listHospitals } from '../../hospitals/queries';
import { createDoctor, updateDoctor } from '../queries';
import { doctorFormSchema, type DoctorFormOutput, type DoctorFormValues } from '../schema';

interface Props {
  visible: boolean;
  onClose: () => void;
  doctor?: Doctor;
  /** Only name + department (quick inline add inside the visit form). */
  compact?: boolean;
  initialName?: string;
  /** Pre-selected hospital for new doctors. */
  hospitalId?: string | null;
  onSaved?: (id: string) => void;
}

export function DoctorFormSheet({
  visible,
  onClose,
  doctor,
  compact,
  initialName,
  hospitalId,
  onSaved,
}: Props) {
  const db = useDb();
  const { data: hospitals } = useDbQuery((d) => listHospitals(d), []);
  const {
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<DoctorFormValues, unknown, DoctorFormOutput>({
    resolver: zodResolver(doctorFormSchema),
    values: {
      name: doctor?.name ?? initialName ?? '',
      department: doctor?.department ?? '',
      hospitalId: doctor ? doctor.hospitalId : (hospitalId ?? null),
      phone: doctor?.phone ?? '',
      consultDays: doctor?.consultDays ?? '',
      fee: doctor?.fee ?? null,
      notes: doctor?.notes ?? '',
    },
  });

  const submit = handleSubmit(async (v) => {
    try {
      const id = doctor ? doctor.id : await createDoctor(db, v);
      if (doctor) await updateDoctor(db, doctor.id, v);
      reset();
      onSaved?.(id);
      onClose();
    } catch {
      toast.error(strings.errors.generic);
    }
  });

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={doctor ? strings.directory.editDoctor : strings.directory.addDoctor}
    >
      <View className="gap-4 pb-2">
        <Controller
          control={control}
          name="name"
          render={({ field }) => (
            <Input
              label="Doctor name"
              placeholder="Dr. "
              autoCapitalize="words"
              value={field.value}
              onChangeText={field.onChange}
              error={errors.name?.message}
            />
          )}
        />
        <Controller
          control={control}
          name="department"
          render={({ field }) => (
            <Input
              label="Department"
              autoCapitalize="words"
              value={field.value ?? ''}
              onChangeText={field.onChange}
            />
          )}
        />
        {compact ? null : (
          <>
            <View className="gap-1.5">
              <Text className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
                Hospital
              </Text>
              <Controller
                control={control}
                name="hospitalId"
                render={({ field }) => (
                  <View className="flex-row flex-wrap gap-2">
                    {(hospitals ?? []).map((h) => (
                      <Chip
                        key={h.id}
                        label={h.name}
                        selected={field.value === h.id}
                        onPress={() => field.onChange(field.value === h.id ? null : h.id)}
                      />
                    ))}
                  </View>
                )}
              />
            </View>
            <Controller
              control={control}
              name="consultDays"
              render={({ field }) => (
                <Input
                  label="Consulting days"
                  placeholder="Mon, Wed, Fri"
                  value={field.value ?? ''}
                  onChangeText={field.onChange}
                />
              )}
            />
            <Controller
              control={control}
              name="fee"
              render={({ field }) => (
                <AmountInput
                  label="Fee"
                  valuePaise={field.value ?? null}
                  onChangePaise={field.onChange}
                />
              )}
            />
            <Controller
              control={control}
              name="phone"
              render={({ field }) => (
                <Input
                  label="Phone"
                  keyboardType="phone-pad"
                  value={field.value ?? ''}
                  onChangeText={field.onChange}
                />
              )}
            />
            <Controller
              control={control}
              name="notes"
              render={({ field }) => (
                <Input
                  label="Notes"
                  multiline
                  value={field.value ?? ''}
                  onChangeText={field.onChange}
                />
              )}
            />
          </>
        )}
        <Button
          title={strings.common.save}
          fullWidth
          loading={isSubmitting}
          onPress={() => void submit()}
        />
      </View>
    </Sheet>
  );
}
