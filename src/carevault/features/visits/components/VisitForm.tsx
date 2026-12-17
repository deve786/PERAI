import { useNavigation, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Controller, useWatch, type UseFormReturn } from 'react-hook-form';
import { ScrollView, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { Button, Chip, DatePicker, Input, Screen, SearchPickerField } from '@cv/components/ui';
import { VISIT_TYPES } from '@cv/db/schema';
import { useDbQuery } from '@cv/db/useDbQuery';
import { FOLLOW_UP_PRESETS, followUpFromPreset, type FollowUpPreset } from '@cv/lib/dates';
import { DEPARTMENTS, VISIT_TYPE_LABEL } from '@cv/lib/docTypes';
import { confirmAsync } from '@cv/lib/confirm';
import { strings } from '@cv/lib/strings';
import { toast } from '@cv/store/toast';
import { AiOfferCard } from '../../ai/components/AiOfferCard';
import { DocumentDraftList } from '../../documents/components/DocumentDraftList';
import { pickOnePhoto } from '../../documents/pickers';
import { DoctorFormSheet } from '../../doctors/components/DoctorFormSheet';
import { listDoctors } from '../../doctors/queries';
import { ExpenseRows } from '../../expenses/components/ExpenseRows';
import { HospitalFormSheet } from '../../hospitals/components/HospitalFormSheet';
import { listHospitals } from '../../hospitals/queries';
import { useScanIntake } from '../../ocr/useScanIntake';
import { useProfiles } from '../../profiles/hooks';
import { listSavedDepartments } from '../departments';
import type { VisitFormValues } from '../schema';
import { MedicineRows } from './MedicineRows';
import { TagInput } from './TagInput';

/** Minimal typing for the `beforeRemove` event (not part of expo-router's generic typings). */
interface GuardNav {
  addListener: (
    type: 'beforeRemove',
    cb: (e: { preventDefault: () => void; data: { action: unknown } }) => void,
  ) => () => void;
  dispatch: (action: unknown) => void;
}

interface Props {
  form: UseFormReturn<VisitFormValues>;
  onSubmit: (values: VisitFormValues) => Promise<void>;
  submitLabel: string;
}

const SectionTitle = ({ children }: { children: string }) => (
  <Text
    accessibilityRole="header"
    className="mt-2 text-lg font-semibold text-neutral-900 dark:text-neutral-50"
  >
    {children}
  </Text>
);

export function VisitForm({ form, onSubmit, submitLabel }: Props) {
  const router = useRouter();
  const {
    detected,
    hospitalSuggestion,
    dismissSuggestion,
    doctorSuggestion,
    dismissDoctorSuggestion,
    aiOffer,
    aiSuggestions,
  } = useScanIntake(form);
  const navigation = useNavigation();
  const {
    control,
    handleSubmit,
    setValue,
    formState: { errors, isDirty, isSubmitting, isSubmitSuccessful },
  } = form;
  const profiles = useProfiles();
  const hospitalId = useWatch({ control, name: 'hospitalId' });
  const doctorId = useWatch({ control, name: 'doctorId' });
  const docsCount = useWatch({ control, name: 'docs' }).length;
  const department = useWatch({ control, name: 'department' });
  const followUpDate = useWatch({ control, name: 'followUpDate' });
  const [customFollowUp, setCustomFollowUp] = useState(false);
  const [addHospital, setAddHospital] = useState<string | null>(null);
  const [addDoctor, setAddDoctor] = useState<string | null>(null);

  const hospitals = useDbQuery((db) => listHospitals(db), []);
  const savedDepartments = useDbQuery((db) => listSavedDepartments(db), []);
  const doctors = useDbQuery((db) => listDoctors(db, { hospitalId }), [hospitalId]);

  // Fall back to the first profile if the form was created before profiles finished loading
  // (otherwise saving fails validation on a field the user cannot see).
  useEffect(() => {
    if (!form.getValues('profileId') && profiles[0]) form.setValue('profileId', profiles[0].id);
  }, [form, profiles]);

  // Ask before leaving with unsaved changes. Uses a plain beforeRemove listener and a ref so that
  // confirming "Discard" really lets the navigation go through.
  const guardRef = useRef({ dirty: false, allowLeave: false });
  useEffect(() => {
    guardRef.current.dirty = isDirty && !isSubmitSuccessful;
  }, [isDirty, isSubmitSuccessful]);
  useEffect(
    () =>
      (navigation as unknown as GuardNav).addListener('beforeRemove', (e) => {
        const g = guardRef.current;
        if (!g.dirty || g.allowLeave) return;
        e.preventDefault();
        void confirmAsync(
          'Discard changes?',
          'You have unsaved changes on this visit.',
          'Discard',
          true,
        ).then((ok) => {
          if (!ok) return;
          g.allowLeave = true;
          (navigation as unknown as GuardNav).dispatch(e.data.action);
        });
      }),
    [navigation],
  );

  const onInvalid = (errs: typeof errors) => {
    // Errors can be nested (a medicine in the list), so look for the first message at any depth.
    const find = (node: unknown): string | undefined => {
      if (!node || typeof node !== 'object') return undefined;
      const msg = (node as { message?: unknown }).message;
      if (typeof msg === 'string' && msg) return msg;
      for (const child of Object.values(node as object)) {
        const found = find(child);
        if (found) return found;
      }
      return undefined;
    };
    toast.error(find(errs) || 'Please check the highlighted fields.');
  };

  // Departments used before come first, then the built-in list; typing filters both.
  const deptSuggestions = (() => {
    const q = department.trim().toLowerCase();
    const saved = savedDepartments.data ?? [];
    const all = [
      ...saved,
      ...DEPARTMENTS.filter((d) => !saved.some((s) => s.toLowerCase() === d.toLowerCase())),
    ];
    return all
      .filter((d) => (q ? d.toLowerCase().includes(q) && d.toLowerCase() !== q : saved.includes(d)))
      .slice(0, q ? 6 : 10);
  })();

  const activePreset = (Object.keys(FOLLOW_UP_PRESETS) as FollowUpPreset[]).find(
    (p) => followUpDate && followUpDate === followUpFromPreset(p),
  );

  return (
    <Screen
      noTopInset
      footer={
        <Button
          title={submitLabel}
          fullWidth
          loading={isSubmitting}
          onPress={() => void handleSubmit(onSubmit, onInvalid)()}
        />
      }
    >
      {profiles.length > 1 ? (
        <Controller
          control={control}
          name="profileId"
          render={({ field }) => (
            <View className="gap-1.5">
              <Text className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
                For
              </Text>
              <View className="flex-row flex-wrap gap-2">
                {profiles.map((p) => (
                  <Chip
                    key={p.id}
                    label={p.name}
                    selected={field.value === p.id}
                    onPress={() => field.onChange(p.id)}
                  />
                ))}
              </View>
            </View>
          )}
        />
      ) : null}

      <SectionTitle>Documents</SectionTitle>
      <Controller
        control={control}
        name="docs"
        render={({ field }) => (
          <DocumentDraftList
            value={field.value}
            onChange={field.onChange}
            onScan={() => router.push('/carevault/scan')}
            onPickPhoto={async () => {
              const photo = await pickOnePhoto();
              if (photo) router.push({ pathname: '/carevault/scan', params: { src: photo.uri } });
            }}
          />
        )}
      />

      {docsCount > 0 ? <AiOfferCard /> : null}
      {aiOffer ? (
        <View className="gap-3 rounded-card border border-accent bg-accent-soft p-4 dark:bg-neutral-900">
          <Text className="text-lg font-semibold text-neutral-900 dark:text-neutral-50">
            Couldn’t read this paper on the phone
          </Text>
          <Text className="text-base text-neutral-700 dark:text-neutral-300">
            Handwriting is hard for the on-phone reader. The AI can read it and fill the form. This
            sends only this one photo to Google Gemini.
          </Text>
          <View className="flex-row gap-3">
            <View className="flex-1">
              <Button title="Read with AI" fullWidth loading={aiOffer.busy} onPress={aiOffer.run} />
            </View>
            <View className="flex-1">
              <Button
                title="No thanks"
                variant="secondary"
                fullWidth
                disabled={aiOffer.busy}
                onPress={aiOffer.dismiss}
              />
            </View>
          </View>
        </View>
      ) : null}

      <SectionTitle>Visit</SectionTitle>
      <Controller
        control={control}
        name="hospitalId"
        render={({ field }) => (
          <SearchPickerField
            label="Hospital"
            placeholder="Select hospital"
            value={field.value}
            detected={detected.hospitalId}
            options={(hospitals.data ?? []).map((h) => ({
              id: h.id,
              label: h.name,
              sublabel: h.place ?? undefined,
            }))}
            onChange={(id) => {
              field.onChange(id);
              setValue('doctorId', null);
            }}
            onAddNew={(q) => setAddHospital(q)}
            addNewLabel="Add hospital"
          />
        )}
      />
      {hospitalSuggestion && !hospitalId ? (
        <View className="flex-row flex-wrap items-center gap-2">
          <Text className="text-sm text-amber-700 dark:text-amber-400">Detected hospital:</Text>
          <Chip
            label={`Add “${hospitalSuggestion}”`}
            small
            onPress={() => {
              setAddHospital(hospitalSuggestion);
              dismissSuggestion();
            }}
          />
        </View>
      ) : null}
      <Controller
        control={control}
        name="doctorId"
        render={({ field }) => (
          <SearchPickerField
            label="Doctor"
            placeholder="Select doctor"
            value={field.value}
            detected={detected.doctorId}
            options={(doctors.data ?? []).map((d) => ({
              id: d.id,
              label: d.name,
              sublabel: d.department ?? undefined,
            }))}
            onChange={(id) => {
              field.onChange(id);
              const doc = (doctors.data ?? []).find((d) => d.id === id);
              if (doc?.department && !form.getValues('department').trim()) {
                setValue('department', doc.department, { shouldDirty: true });
              }
            }}
            onAddNew={(q) => setAddDoctor(q)}
            addNewLabel="Add doctor"
          />
        )}
      />
      {doctorSuggestion && !doctorId ? (
        <View className="flex-row flex-wrap items-center gap-2">
          <Text className="text-sm text-amber-700 dark:text-amber-400">Detected doctor:</Text>
          <Chip
            label={`Add “${doctorSuggestion}”`}
            small
            onPress={() => {
              setAddDoctor(doctorSuggestion);
              dismissDoctorSuggestion();
            }}
          />
        </View>
      ) : null}
      <Controller
        control={control}
        name="opNumber"
        render={({ field }) => (
          <Input
            label="OP number"
            placeholder="e.g. 48213"
            autoCapitalize="characters"
            value={field.value}
            onChangeText={field.onChange}
            detected={detected.opNumber}
            className="font-mono"
          />
        )}
      />
      <Controller
        control={control}
        name="visitDate"
        render={({ field }) => (
          <DatePicker
            label="Visit date"
            value={field.value}
            onChange={(v) => field.onChange(v ?? '')}
            maximumDate={new Date()}
            detected={detected.visitDate}
            error={errors.visitDate?.message}
          />
        )}
      />
      <Controller
        control={control}
        name="department"
        render={({ field }) => (
          <View className="gap-2">
            <Input
              label="Department"
              placeholder="e.g. General Medicine"
              autoCapitalize="words"
              value={field.value}
              onChangeText={field.onChange}
              detected={detected.department}
            />
            {deptSuggestions.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerClassName="gap-2"
              >
                {deptSuggestions.map((d) => (
                  <Chip key={d} label={d} small onPress={() => field.onChange(d)} />
                ))}
              </ScrollView>
            ) : null}
          </View>
        )}
      />
      <Controller
        control={control}
        name="visitType"
        render={({ field }) => (
          <View className="gap-1.5">
            <Text className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
              Visit type
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerClassName="gap-2"
            >
              {VISIT_TYPES.map((t) => (
                <Chip
                  key={t}
                  label={VISIT_TYPE_LABEL[t]}
                  selected={field.value === t}
                  onPress={() => field.onChange(t)}
                />
              ))}
            </ScrollView>
          </View>
        )}
      />

      <SectionTitle>Details</SectionTitle>
      {(['reason', 'diagnosis', 'notes'] as const).map((name) => (
        <Controller
          key={name}
          control={control}
          name={name}
          render={({ field }) => (
            <Input
              label={
                name === 'reason'
                  ? 'Reason / symptoms'
                  : name === 'diagnosis'
                    ? 'Diagnosis'
                    : 'Notes'
              }
              multiline
              value={field.value}
              onChangeText={field.onChange}
              detected={detected[name]}
            />
          )}
        />
      ))}

      <SectionTitle>Follow-up</SectionTitle>
      <View className="flex-row flex-wrap gap-2">
        {(Object.keys(FOLLOW_UP_PRESETS) as FollowUpPreset[]).map((p) => (
          <Chip
            key={p}
            label={FOLLOW_UP_PRESETS[p].label}
            selected={activePreset === p && !customFollowUp}
            onPress={() => {
              setCustomFollowUp(false);
              setValue('followUpDate', followUpFromPreset(p), { shouldDirty: true });
            }}
          />
        ))}
        <Chip
          label="Custom date"
          selected={customFollowUp}
          onPress={() => setCustomFollowUp(true)}
        />
        <Chip
          label="None"
          selected={!followUpDate && !customFollowUp}
          onPress={() => {
            setCustomFollowUp(false);
            setValue('followUpDate', null, { shouldDirty: true });
          }}
        />
      </View>
      {followUpDate || customFollowUp ? (
        <Controller
          control={control}
          name="followUpDate"
          render={({ field }) => (
            <DatePicker
              label="Follow-up date"
              value={field.value}
              onChange={field.onChange}
              minimumDate={new Date()}
              clearable
            />
          )}
        />
      ) : null}

      <SectionTitle>Medicines</SectionTitle>
      <Controller
        control={control}
        name="medicines"
        render={({ field }) => (
          <MedicineRows value={field.value} onChange={field.onChange} suggestions={aiSuggestions} />
        )}
      />

      <SectionTitle>Expenses</SectionTitle>
      <Controller
        control={control}
        name="expenses"
        render={({ field }) => <ExpenseRows value={field.value} onChange={field.onChange} />}
      />

      <SectionTitle>Tags</SectionTitle>
      <Controller
        control={control}
        name="tags"
        render={({ field }) => <TagInput value={field.value} onChange={field.onChange} />}
      />

      <HospitalFormSheet
        visible={addHospital !== null}
        compact
        initialName={addHospital ?? ''}
        onClose={() => setAddHospital(null)}
        onSaved={(id) => {
          setValue('hospitalId', id, { shouldDirty: true });
          setValue('doctorId', null);
        }}
      />
      <DoctorFormSheet
        visible={addDoctor !== null}
        compact
        initialName={addDoctor ?? ''}
        hospitalId={hospitalId}
        onClose={() => setAddDoctor(null)}
        onSaved={(id) => setValue('doctorId', id, { shouldDirty: true })}
      />
      <Text className="text-center text-xs text-neutral-400">
        {strings.common.optional}: everything except date
      </Text>
    </Screen>
  );
}
