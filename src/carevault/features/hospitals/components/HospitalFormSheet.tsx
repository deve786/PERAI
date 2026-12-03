import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { View } from 'react-native';

import { AmountInput, Button, Input, Sheet } from '@cv/components/ui';
import { useDb } from '@cv/db/DbProvider';
import type { Hospital } from '@cv/db/schema';
import { strings } from '@cv/lib/strings';
import { toast } from '@cv/store/toast';

import { createHospital, updateHospital } from '../queries';
import { hospitalFormSchema, type HospitalFormOutput, type HospitalFormValues } from '../schema';

interface Props {
  visible: boolean;
  onClose: () => void;
  /** Editing when provided, creating otherwise. */
  hospital?: Hospital;
  /** Only name + place (used for quick inline add inside the visit form). */
  compact?: boolean;
  initialName?: string;
  onSaved?: (id: string) => void;
}

export function HospitalFormSheet({
  visible,
  onClose,
  hospital,
  compact,
  initialName,
  onSaved,
}: Props) {
  const db = useDb();
  const {
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<HospitalFormValues, unknown, HospitalFormOutput>({
    resolver: zodResolver(hospitalFormSchema),
    values: {
      name: hospital?.name ?? initialName ?? '',
      place: hospital?.place ?? '',
      phone: hospital?.phone ?? '',
      opTimings: hospital?.opTimings ?? '',
      opFee: hospital?.opFee ?? null,
      notes: hospital?.notes ?? '',
    },
  });

  const submit = handleSubmit(async (v) => {
    try {
      const id = hospital ? hospital.id : await createHospital(db, v);
      if (hospital) await updateHospital(db, hospital.id, v);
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
      title={hospital ? strings.directory.editHospital : strings.directory.addHospital}
    >
      <View className="gap-4 pb-2">
        <Controller
          control={control}
          name="name"
          render={({ field }) => (
            <Input
              label="Hospital name"
              autoCapitalize="words"
              value={field.value}
              onChangeText={field.onChange}
              error={errors.name?.message}
            />
          )}
        />
        <Controller
          control={control}
          name="place"
          render={({ field }) => (
            <Input
              label="Place"
              autoCapitalize="words"
              value={field.value ?? ''}
              onChangeText={field.onChange}
            />
          )}
        />
        {compact ? null : (
          <>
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
              name="opTimings"
              render={({ field }) => (
                <Input
                  label="OP timings"
                  placeholder="Mon–Sat 8:00–12:30"
                  value={field.value ?? ''}
                  onChangeText={field.onChange}
                />
              )}
            />
            <Controller
              control={control}
              name="opFee"
              render={({ field }) => (
                <AmountInput
                  label="OP fee"
                  valuePaise={field.value ?? null}
                  onChangePaise={field.onChange}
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
