import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { Pressable, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { Button, Chip, DatePicker, Input, Screen } from '@cv/components/ui';
import { BLOOD_GROUPS, RELATIONS } from '@cv/db/schema';
import { strings } from '@cv/lib/strings';

import {
  PROFILE_COLORS,
  profileFormSchema,
  type ProfileFormOutput,
  type ProfileFormValues,
} from '../schema';

interface ProfileFormProps {
  defaultValues?: Partial<ProfileFormValues>;
  submitLabel: string;
  /** Hide relation picker (onboarding always creates "self"). */
  lockRelation?: boolean;
  onSubmit: (values: ProfileFormOutput) => Promise<void> | void;
}

export function ProfileForm({
  defaultValues,
  submitLabel,
  lockRelation,
  onSubmit,
}: ProfileFormProps) {
  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ProfileFormValues, unknown, ProfileFormOutput>({
    resolver: zodResolver(profileFormSchema),
    defaultValues: {
      name: '',
      relation: 'self',
      dob: null,
      bloodGroup: null,
      allergies: '',
      chronicConditions: '',
      color: PROFILE_COLORS[0],
      ...defaultValues,
    },
  });

  return (
    <Screen
      footer={
        <Button
          title={submitLabel}
          fullWidth
          loading={isSubmitting}
          onPress={() => void handleSubmit(onSubmit)()}
        />
      }
    >
      <Controller
        control={control}
        name="name"
        render={({ field }) => (
          <Input
            label="Name"
            placeholder="Full name"
            autoCapitalize="words"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={errors.name?.message}
          />
        )}
      />

      {lockRelation ? null : (
        <View className="gap-1.5">
          <Text className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
            Relation
          </Text>
          <Controller
            control={control}
            name="relation"
            render={({ field }) => (
              <View className="flex-row flex-wrap gap-2">
                {RELATIONS.map((r) => (
                  <Chip
                    key={r}
                    label={r.charAt(0).toUpperCase() + r.slice(1)}
                    selected={field.value === r}
                    onPress={() => field.onChange(r)}
                  />
                ))}
              </View>
            )}
          />
        </View>
      )}

      <Controller
        control={control}
        name="dob"
        render={({ field }) => (
          <DatePicker
            label={`Date of birth (${strings.common.optional.toLowerCase()})`}
            value={field.value ?? null}
            onChange={field.onChange}
            maximumDate={new Date()}
            clearable
          />
        )}
      />

      <View className="gap-1.5">
        <Text className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
          Blood group
        </Text>
        <Controller
          control={control}
          name="bloodGroup"
          render={({ field }) => (
            <View className="flex-row flex-wrap gap-2">
              {BLOOD_GROUPS.map((g) => (
                <Chip
                  key={g}
                  label={g}
                  selected={field.value === g}
                  onPress={() => field.onChange(field.value === g ? null : g)}
                />
              ))}
            </View>
          )}
        />
      </View>

      <Controller
        control={control}
        name="allergies"
        render={({ field }) => (
          <Input
            label="Allergies"
            placeholder="e.g. Penicillin"
            value={field.value ?? ''}
            onChangeText={field.onChange}
          />
        )}
      />
      <Controller
        control={control}
        name="chronicConditions"
        render={({ field }) => (
          <Input
            label="Chronic conditions"
            placeholder="e.g. Diabetes, Hypertension"
            value={field.value ?? ''}
            onChangeText={field.onChange}
          />
        )}
      />

      <View className="gap-1.5">
        <Text className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
          Profile color
        </Text>
        <Controller
          control={control}
          name="color"
          render={({ field }) => (
            <View className="flex-row flex-wrap gap-3">
              {PROFILE_COLORS.map((c) => (
                <Pressable
                  key={c}
                  accessibilityRole="button"
                  accessibilityLabel={`Color ${c}`}
                  accessibilityState={{ selected: field.value === c }}
                  onPress={() => field.onChange(c)}
                  className={`h-12 w-12 items-center justify-center rounded-full ${
                    field.value === c ? 'border-4 border-neutral-900 dark:border-white' : ''
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </View>
          )}
        />
      </View>
    </Screen>
  );
}
