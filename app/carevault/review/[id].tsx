import { parseResponseSchema, type ParseResponse } from '@shared/schemas';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { Button, Chip, DatePicker, Input, Screen } from '@cv/components/ui';
import { useDb } from '@cv/db/DbProvider';
import { EXPENSE_CATEGORIES } from '@cv/db/schema';
import { useDbQuery } from '@cv/db/useDbQuery';
import {
  confirmBill,
  confirmLab,
  confirmOpTicket,
  confirmPrescription,
  type ConfirmContext,
  type ConfirmSummary,
} from '@cv/features/ai/confirm';
import { ConfField } from '@cv/features/ai/components/ConfField';
import { cancelJob, getJobWithDoc } from '@cv/features/ai/queries';
import {
  billForm,
  billMismatch,
  countChanges,
  opForm,
  prescriptionForm,
  type BillForm,
  type OpForm,
  type PrescriptionForm,
} from '@cv/features/ai/reviewModel';
import { uriFor } from '@cv/features/documents/storage';
import { emptyLabDraft, draftsFromReport, withFlag, type LabDraft } from '@cv/features/labs/model';
import { MedicineEditor } from '@cv/features/medicines/components/MedicineEditor';
import { checkDraft, emptyDraft } from '@cv/features/medicines/model';
import { confirmAsync } from '@cv/lib/confirm';
import { formatDisplayDate, todayIso } from '@cv/lib/dates';
import { EXPENSE_CATEGORY_LABEL } from '@cv/lib/docTypes';
import { strings } from '@cv/lib/strings';
import { toast } from '@cv/store/toast';

type FormState =
  | { kind: 'prescription'; f: PrescriptionForm }
  | { kind: 'lab'; labName: string; reportDate: string; tests: LabDraft[] }
  | { kind: 'op'; f: OpForm }
  | { kind: 'bill'; f: BillForm }
  | { kind: 'unknown' };

function initialState(p: ParseResponse, visitDate: string): FormState {
  switch (p.doc_type) {
    case 'prescription':
      return { kind: 'prescription', f: prescriptionForm(p.data, visitDate) };
    case 'lab_report':
      return {
        kind: 'lab',
        labName: p.data.lab_name ?? '',
        reportDate: p.data.report_date ?? visitDate,
        tests: draftsFromReport(p.data),
      };
    case 'op_ticket':
      return { kind: 'op', f: opForm(p.data) };
    case 'bill':
      return { kind: 'bill', f: billForm(p.data) };
    default:
      return { kind: 'unknown' };
  }
}

function summaryText(s: ConfirmSummary): string {
  const parts: string[] = [];
  if (s.medicines)
    parts.push(`${s.medicines} medicine${s.medicines === 1 ? '' : 's'} added, reminders set`);
  if (s.labs) parts.push(`${s.labs} lab value${s.labs === 1 ? '' : 's'} saved`);
  if (s.expenses) parts.push(`${s.expenses} expense${s.expenses === 1 ? '' : 's'} added`);
  if (s.followUpDate) parts.push(`follow-up on ${formatDisplayDate(s.followUpDate)}`);
  return parts.length ? parts.join('; ') : 'Saved';
}

export default function ReviewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useDb();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const jobQ = useDbQuery((d) => getJobWithDoc(d, id), [id]);
  const item = jobQ.data;
  const parsedInfo = useMemo<{ form: FormState; docType: string } | null>(() => {
    if (!item) return null;
    let raw: unknown = null;
    try {
      raw = item.job.resultJson ? JSON.parse(item.job.resultJson) : null;
    } catch {
      raw = null;
    }
    const parsed = parseResponseSchema.safeParse(raw);
    if (!parsed.success) return { form: { kind: 'unknown' }, docType: 'unknown' };
    return { form: initialState(parsed.data, todayIso()), docType: parsed.data.doc_type };
  }, [item]);
  const [edited, setEdited] = useState<FormState | null>(null);
  const initial = parsedInfo?.form ?? null;
  const state = edited ?? initial;
  const setState = setEdited;
  const [showImage, setShowImage] = useState(true);
  const [busy, setBusy] = useState(false);

  if (!item || !state) return null;
  const { job, doc } = item;
  const ctx = (): ConfirmContext => ({
    job,
    doc,
    profileId: item.profileId,
    rawResultJson: job.resultJson ?? '{}',
    fieldsChanged: countChanges(initial, state),
    docType: parsedInfo?.docType ?? 'unknown',
  });

  const finish = (s: ConfirmSummary) => {
    toast.success(summaryText(s));
    router.back();
  };

  const run = async (fn: () => Promise<ConfirmSummary>) => {
    setBusy(true);
    try {
      finish(await fn());
    } catch {
      toast.error(strings.errors.generic);
    } finally {
      setBusy(false);
    }
  };

  const discard = async () => {
    if (
      !(await confirmAsync(
        'Discard this reading?',
        'Nothing will be saved from this paper.',
        'Discard',
        true,
      ))
    )
      return;
    await cancelJob(db, job.id);
    router.back();
  };

  const confirm = (saveMedicines = true) => {
    if (state.kind === 'prescription') {
      const f = state.f;
      if (saveMedicines) {
        const bad = f.medicines.map((m) => checkDraft(m).errors[0]).find(Boolean);
        if (bad) return toast.error(bad);
      }
      void run(() =>
        confirmPrescription(db, ctx(), {
          medicines: f.medicines,
          doctorName: f.doctorName,
          hospitalName: f.hospitalName,
          diagnosis: f.diagnosis,
          followUpDate: f.followUpDecision === 'accept' ? f.followUpDate : null,
          followUpIsSuggested: f.followUpDate === f.followUp?.date,
          saveMedicines,
        }),
      );
    } else if (state.kind === 'lab') {
      void run(() =>
        confirmLab(db, ctx(), {
          tests: state.tests,
          labName: state.labName,
          reportDate: state.reportDate,
        }),
      );
    } else if (state.kind === 'op') {
      const f = state.f;
      void run(() =>
        confirmOpTicket(db, ctx(), {
          hospitalName: f.hospitalName.value,
          opNumber: f.opNumber.value,
          visitDate: f.visitDate.value,
          department: f.department.value,
          doctorName: f.doctorName.value,
          feeRupees: f.fee.value,
        }),
      );
    } else if (state.kind === 'bill') {
      void run(() => confirmBill(db, ctx(), state.f));
    }
  };

  const imageUri = uriFor(doc.thumbnailPath ?? doc.filePath);
  const canConfirm = state.kind !== 'unknown';

  return (
    <Screen
      noTopInset
      footer={
        <View className="gap-2">
          {canConfirm ? (
            <Button title="Confirm & save" fullWidth loading={busy} onPress={() => confirm(true)} />
          ) : null}
          <View className="flex-row gap-2">
            {state.kind === 'prescription' ? (
              <View className="flex-1">
                <Button
                  title="Save without medicines"
                  variant="secondary"
                  fullWidth
                  onPress={() => confirm(false)}
                />
              </View>
            ) : null}
            <View className="flex-1">
              <Button title="Discard" variant="ghost" fullWidth onPress={() => void discard()} />
            </View>
          </View>
        </View>
      }
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={showImage ? 'Hide the paper' : 'Show the paper'}
        onPress={() => setShowImage((v) => !v)}
      >
        {showImage ? (
          <Image
            source={{ uri: imageUri }}
            style={{ width: width - 32, height: 220, borderRadius: 12 }}
            contentFit="contain"
          />
        ) : (
          <Text className="text-base text-accent">Show the paper</Text>
        )}
      </Pressable>
      <Text className="text-sm text-neutral-600 dark:text-neutral-400">
        Check each field. Green is clear, amber needs a look, red was not found or unclear.
      </Text>

      {state.kind === 'unknown' ? (
        <Text className="text-base text-neutral-700 dark:text-neutral-300">
          The app could not understand this paper. You can discard this reading and fill the visit
          in by hand.
        </Text>
      ) : null}

      {state.kind === 'prescription' ? (
        <PrescriptionReview f={state.f} onChange={(f) => setState({ kind: 'prescription', f })} />
      ) : null}
      {state.kind === 'lab' ? (
        <LabReview s={state} onChange={(p) => setState({ ...state, ...p })} />
      ) : null}
      {state.kind === 'op' ? (
        <OpReview f={state.f} onChange={(f) => setState({ kind: 'op', f })} />
      ) : null}
      {state.kind === 'bill' ? (
        <BillReview f={state.f} onChange={(f) => setState({ kind: 'bill', f })} />
      ) : null}

      <Text className="text-center text-sm text-neutral-500">{strings.ai.disclaimer}</Text>
    </Screen>
  );
}

// ----------------------------------------------------------------- Prescription
function PrescriptionReview({
  f,
  onChange,
}: {
  f: PrescriptionForm;
  onChange: (f: PrescriptionForm) => void;
}) {
  // Amber/red medicines first.
  const order = f.medicines
    .map((m, i) => ({ m, i }))
    .sort((a, b) => (a.m.confidence ?? 1) - (b.m.confidence ?? 1));
  return (
    <>
      <Text className="text-lg font-semibold text-neutral-900 dark:text-neutral-50">Medicines</Text>
      {order.map(({ m, i }) => (
        <MedicineEditor
          key={m.key}
          draft={m}
          showConfidence
          explainable
          onChange={(d) =>
            onChange({ ...f, medicines: f.medicines.map((x, j) => (j === i ? d : x)) })
          }
          onRemove={() => onChange({ ...f, medicines: f.medicines.filter((_, j) => j !== i) })}
        />
      ))}
      <Button
        title="Add a medicine"
        variant="secondary"
        fullWidth
        onPress={() => onChange({ ...f, medicines: [...f.medicines, emptyDraft()] })}
      />

      <Text className="text-lg font-semibold text-neutral-900 dark:text-neutral-50">
        Visit details
      </Text>
      <Input
        label="Doctor"
        value={f.doctorName}
        onChangeText={(doctorName) => onChange({ ...f, doctorName })}
      />
      <Input
        label="Hospital"
        value={f.hospitalName}
        onChangeText={(hospitalName) => onChange({ ...f, hospitalName })}
      />
      <Input
        label="Diagnosis (as written)"
        multiline
        value={f.diagnosis}
        onChangeText={(diagnosis) => onChange({ ...f, diagnosis })}
      />

      {f.followUp ? (
        <View className="gap-2 rounded-card border border-accent bg-accent-soft p-4 dark:bg-neutral-900">
          <Text className="text-base font-semibold text-neutral-900 dark:text-neutral-50">
            Follow-up
          </Text>
          <Text className="text-base text-neutral-700 dark:text-neutral-300">
            {f.followUp.text ? `Doctor wrote “${f.followUp.text}” → ` : ''}
            {formatDisplayDate(f.followUp.date)}. Set follow-up?
          </Text>
          <View className="flex-row flex-wrap gap-2">
            <Chip
              label="Accept"
              selected={f.followUpDecision === 'accept' && f.followUpDate === f.followUp.date}
              onPress={() =>
                onChange({ ...f, followUpDecision: 'accept', followUpDate: f.followUp!.date })
              }
            />
            <Chip
              label="Change date"
              selected={f.followUpDecision === 'accept' && f.followUpDate !== f.followUp.date}
              onPress={() =>
                onChange({
                  ...f,
                  followUpDecision: 'accept',
                  followUpDate: f.followUpDate ?? f.followUp!.date,
                })
              }
            />
            <Chip
              label="Ignore"
              selected={f.followUpDecision === 'ignore'}
              onPress={() => onChange({ ...f, followUpDecision: 'ignore' })}
            />
          </View>
          {f.followUpDecision === 'accept' ? (
            <DatePicker
              label="Follow-up date"
              value={f.followUpDate}
              onChange={(followUpDate) => onChange({ ...f, followUpDate })}
              minimumDate={new Date()}
            />
          ) : null}
        </View>
      ) : null}

      {f.testsAdvised.length ? (
        <Text className="text-base text-neutral-700 dark:text-neutral-300">
          Tests advised: {f.testsAdvised.join(', ')}
        </Text>
      ) : null}
      {f.advice ? (
        <Text className="text-base text-neutral-700 dark:text-neutral-300">Advice: {f.advice}</Text>
      ) : null}
    </>
  );
}

// ------------------------------------------------------------------------- Lab
function LabReview({
  s,
  onChange,
}: {
  s: Extract<FormState, { kind: 'lab' }>;
  onChange: (p: Partial<typeof s>) => void;
}) {
  const set = (i: number, d: LabDraft) =>
    onChange({ tests: s.tests.map((t, j) => (j === i ? withFlag(d) : t)) });
  return (
    <>
      <Input label="Lab" value={s.labName} onChangeText={(labName) => onChange({ labName })} />
      <DatePicker
        label="Report date"
        value={s.reportDate}
        onChange={(v) => onChange({ reportDate: v ?? s.reportDate })}
        maximumDate={new Date()}
      />
      <Text className="text-lg font-semibold text-neutral-900 dark:text-neutral-50">Tests</Text>
      {s.tests.map((t, i) => (
        <View
          key={t.key}
          className="gap-2 rounded-card border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-900"
        >
          <ConfField
            label="Test"
            value={t.testNameRaw}
            confidence={t.confidence}
            onChangeText={(testNameRaw) => set(i, { ...t, testNameRaw })}
          />
          <View className="flex-row gap-2">
            <View className="flex-1">
              <Input
                label="Value"
                value={t.valueText}
                onChangeText={(valueText) => set(i, { ...t, valueText })}
              />
            </View>
            <View className="flex-1">
              <Input label="Unit" value={t.unit} onChangeText={(unit) => set(i, { ...t, unit })} />
            </View>
          </View>
          <Input
            label="Reference range"
            value={t.refText}
            onChangeText={(refText) => set(i, { ...t, refText })}
          />
          <Text className="text-sm text-neutral-600 dark:text-neutral-400">
            {t.testCode ? 'Matched to a known test.' : 'Kept as written (not in our test list).'}{' '}
            Flag: {t.flag}
          </Text>
          <Button
            title="Remove"
            variant="ghost"
            onPress={() => onChange({ tests: s.tests.filter((_, j) => j !== i) })}
          />
        </View>
      ))}
      <Button
        title="Add a test"
        variant="secondary"
        fullWidth
        onPress={() => onChange({ tests: [...s.tests, emptyLabDraft()] })}
      />
    </>
  );
}

// -------------------------------------------------------------------- OP ticket
function OpReview({ f, onChange }: { f: OpForm; onChange: (f: OpForm) => void }) {
  const field = (key: keyof OpForm, label: string, kt?: 'decimal-pad') => (
    <ConfField
      label={label}
      value={f[key].value}
      confidence={f[key].confidence}
      keyboardType={kt}
      onChangeText={(value) => onChange({ ...f, [key]: { ...f[key], value, confidence: 1 } })}
    />
  );
  return (
    <>
      {field('hospitalName', 'Hospital')}
      {field('doctorName', 'Doctor')}
      {field('opNumber', 'OP number')}
      {field('visitDate', 'Visit date (yyyy-mm-dd)')}
      {field('department', 'Department')}
      {field('fee', 'Fee (₹)', 'decimal-pad')}
    </>
  );
}

// ------------------------------------------------------------------------- Bill
function BillReview({ f, onChange }: { f: BillForm; onChange: (f: BillForm) => void }) {
  const mismatch = billMismatch(f);
  return (
    <>
      <Input
        label="Hospital"
        value={f.hospitalName}
        onChangeText={(hospitalName) => onChange({ ...f, hospitalName })}
      />
      <Text className="text-lg font-semibold text-neutral-900 dark:text-neutral-50">
        Items → expenses
      </Text>
      {f.items.map((it, i) => (
        <View
          key={it.key}
          className="gap-2 rounded-card border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-900"
        >
          <Input
            label="Item"
            value={it.description}
            onChangeText={(description) =>
              onChange({
                ...f,
                items: f.items.map((x, j) => (j === i ? { ...x, description } : x)),
              })
            }
          />
          <Input
            label="Amount (₹)"
            keyboardType="decimal-pad"
            value={it.amount}
            onChangeText={(amount) =>
              onChange({ ...f, items: f.items.map((x, j) => (j === i ? { ...x, amount } : x)) })
            }
          />
          <View className="flex-row flex-wrap gap-2">
            {EXPENSE_CATEGORIES.map((c) => (
              <Chip
                key={c}
                small
                label={EXPENSE_CATEGORY_LABEL[c]}
                selected={it.category === c}
                onPress={() =>
                  onChange({
                    ...f,
                    items: f.items.map((x, j) => (j === i ? { ...x, category: c } : x)),
                  })
                }
              />
            ))}
          </View>
          <Button
            title="Remove"
            variant="ghost"
            onPress={() => onChange({ ...f, items: f.items.filter((_, j) => j !== i) })}
          />
        </View>
      ))}
      <Input
        label="Bill total (₹)"
        keyboardType="decimal-pad"
        value={f.total}
        onChangeText={(total) => onChange({ ...f, total })}
      />
      {mismatch ? (
        <Text className="text-sm text-amber-700 dark:text-amber-400">{mismatch}</Text>
      ) : null}
    </>
  );
}
