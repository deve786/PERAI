import { useRouter } from 'expo-router';
import {
  CalendarCheck,
  ClipboardList,
  FilePlus,
  FlaskConical,
  MapPin,
  Pencil,
  Phone,
  Pill,
  StickyNote,
  Stethoscope,
  Trash2,
  Wallet,
} from 'lucide-react-native';
import { Linking, Pressable, View, type ViewProps } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { Button, Card, Chip, EmptyState } from '@cv/components/ui';
import { useDb } from '@cv/db/DbProvider';
import type { Medicine } from '@cv/db/schema';
import { useDbQuery } from '@cv/db/useDbQuery';
import { ExplainButton } from '@cv/features/assistant/ExplainButton';
import { FlagBadge } from '@cv/features/labs/components/FlagBadge';
import { listLabValuesForVisit } from '@cv/features/labs/queries';
import { SLOT_LABEL, foodText } from '@cv/features/medicines/dosePlan';
import { rescheduleDoseNotifications } from '@cv/features/medicines/doseNotifications';
import {
  deleteMedicine,
  listMedicinesForVisit,
  restoreMedicine,
} from '@cv/features/medicines/queries';
import { VoiceNotesSection } from '@cv/features/voice/components/VoiceNotesSection';
import { DocumentGallery } from '@cv/features/documents/components/DocumentGallery';
import { confirmAsync } from '@cv/lib/confirm';
import { daysLeftLabel, daysUntil, formatDisplayDate } from '@cv/lib/dates';
import { EXPENSE_CATEGORY_LABEL } from '@cv/lib/docTypes';
import { formatRupees, sumPaise } from '@cv/lib/money';
import { toast } from '@cv/store/toast';

import type { VisitListItem } from '../../types';
import type { VisitDetail } from '../../detailQueries';
import { VisitRow } from '../VisitRow';
import { FetchMedicines } from './FetchMedicines';
import { VisitAiStatus } from '../VisitSmartSections';

const Title = ({ children }: { children: string }) => (
  <Text
    accessibilityRole="header"
    className="text-lg font-semibold text-neutral-900 dark:text-neutral-50"
  >
    {children}
  </Text>
);

function InfoRow({
  icon: Icon,
  label,
  children,
}: {
  icon: typeof Pencil;
  label: string;
  children: string;
}) {
  return (
    <View className="flex-row gap-3">
      <View className="mt-0.5 h-8 w-8 items-center justify-center rounded-full bg-accent-soft dark:bg-neutral-800">
        <Icon size={16} color="#3E7A5A" />
      </View>
      <View className="flex-1">
        <Text className="text-xs font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
          {label}
        </Text>
        <Text selectable className="text-base text-neutral-900 dark:text-neutral-50">
          {children}
        </Text>
      </View>
    </View>
  );
}

function Empty({
  icon,
  title,
  body,
  actionLabel,
  onAction,
}: {
  icon: typeof Pencil;
  title: string;
  body: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <EmptyState
      icon={icon}
      title={title}
      body={body}
      actionLabel={actionLabel}
      onAction={onAction}
    />
  );
}

// ------------------------------------------------------------------ Overview
interface OverviewProps extends ViewProps {
  d: VisitDetail;
  related: VisitListItem[];
}

export function OverviewTab({ d, related }: OverviewProps) {
  const router = useRouter();
  const v = d.visit;
  const followDays = v.followUpDate ? daysUntil(v.followUpDate) : null;
  const hasDetails = !!(v.reason || v.diagnosis || v.notes);
  return (
    <View className="gap-4">
      {v.followUpDate ? (
        <Card className="gap-3 border-accent">
          <View className="flex-row items-center gap-3">
            <CalendarCheck size={26} color="#3E7A5A" />
            <View className="flex-1">
              <Text className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
                Follow-up
              </Text>
              <Text className="text-xl font-bold text-neutral-900 dark:text-neutral-50">
                {formatDisplayDate(v.followUpDate)}
              </Text>
              {followDays !== null ? (
                <Text className="text-base text-neutral-600 dark:text-neutral-400">
                  {daysLeftLabel(followDays)}
                </Text>
              ) : null}
            </View>
          </View>
          <View className="flex-row gap-2">
            <View className="flex-1">
              <Button
                title="Prepare"
                variant="secondary"
                fullWidth
                onPress={() =>
                  router.push({ pathname: '/carevault/prep/[visitId]', params: { visitId: v.id } })
                }
              />
            </View>
            <View className="flex-1">
              <Button
                title="Mark done"
                icon={CalendarCheck}
                fullWidth
                onPress={() => router.push({ pathname: '/carevault/visit/new', params: { fromVisit: v.id } })}
              />
            </View>
          </View>
        </Card>
      ) : null}

      <View className="gap-2">
        <Title>Details</Title>
        <Card className="gap-4">
          {v.reason ? (
            <InfoRow icon={ClipboardList} label="Reason / symptoms">
              {v.reason}
            </InfoRow>
          ) : null}
          {v.diagnosis ? (
            <InfoRow icon={Stethoscope} label="Diagnosis">
              {v.diagnosis}
            </InfoRow>
          ) : null}
          {v.notes ? (
            <InfoRow icon={StickyNote} label="Notes">
              {v.notes}
            </InfoRow>
          ) : null}
          {!hasDetails ? (
            <Text className="text-base text-neutral-500 dark:text-neutral-400">
              No reason, diagnosis or notes recorded. Tap Edit to add them.
            </Text>
          ) : null}
        </Card>
      </View>

      {d.hospital || d.doctor ? (
        <View className="gap-2">
          <Title>Hospital and doctor</Title>
          <Card className="gap-3">
            {d.hospital ? (
              <View className="gap-1">
                <Text className="text-base font-semibold text-neutral-900 dark:text-neutral-50">
                  {d.hospital.name}
                </Text>
                {d.hospital.place ? (
                  <View className="flex-row items-center gap-2">
                    <MapPin size={16} color="#6B7280" />
                    <Text className="text-base text-neutral-700 dark:text-neutral-300">
                      {d.hospital.place}
                    </Text>
                  </View>
                ) : null}
                {d.hospital.opTimings ? (
                  <Text className="text-sm text-neutral-500">
                    OP timings: {d.hospital.opTimings}
                  </Text>
                ) : null}
                {d.hospital.phone ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Call ${d.hospital.name}`}
                    onPress={() => void Linking.openURL(`tel:${d.hospital?.phone}`)}
                    className="min-h-12 flex-row items-center gap-2"
                  >
                    <Phone size={18} color="#3E7A5A" />
                    <Text className="text-base font-medium text-accent">{d.hospital.phone}</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
            {d.doctor ? (
              <View className="gap-1 border-t border-neutral-200 pt-3 dark:border-neutral-800">
                <Text className="text-base font-semibold text-neutral-900 dark:text-neutral-50">
                  {d.doctor.name}
                </Text>
                {d.doctor.department ? (
                  <Text className="text-base text-neutral-700 dark:text-neutral-300">
                    {d.doctor.department}
                  </Text>
                ) : null}
                {d.doctor.consultDays ? (
                  <Text className="text-sm text-neutral-500">Consults: {d.doctor.consultDays}</Text>
                ) : null}
                {d.doctor.phone ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Call ${d.doctor.name}`}
                    onPress={() => void Linking.openURL(`tel:${d.doctor?.phone}`)}
                    className="min-h-12 flex-row items-center gap-2"
                  >
                    <Phone size={18} color="#3E7A5A" />
                    <Text className="text-base font-medium text-accent">{d.doctor.phone}</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </Card>
        </View>
      ) : null}

      {d.tags.length > 0 ? (
        <View className="gap-2">
          <Title>Tags</Title>
          <View className="flex-row flex-wrap gap-2">
            {d.tags.map((t) => (
              <Chip key={t} label={t} small />
            ))}
          </View>
        </View>
      ) : null}

      {related.length > 0 ? (
        <View className="gap-2">
          <Title>Other visits here</Title>
          <View className="gap-3">
            {related.map((r) => (
              <VisitRow key={r.id} visit={r} onPress={() => router.push(`/carevault/visit/${r.id}`)} />
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
}

// -------------------------------------------------------------------- Papers
export function PapersTab({ d, onAdd }: { d: VisitDetail; onAdd: () => void }) {
  const router = useRouter();
  return (
    <View className="gap-3">
      {d.documents.length > 0 ? (
        <>
          <DocumentGallery
            documents={d.documents}
            onOpen={(doc) => router.push(`/carevault/document/${doc.id}`)}
          />
          <VisitAiStatus visitId={d.visit.id} documents={d.documents} />
          <Button
            title="Add more documents"
            icon={FilePlus}
            variant="secondary"
            fullWidth
            onPress={onAdd}
          />
        </>
      ) : (
        <Empty
          icon={FilePlus}
          title="No documents yet"
          body="Add the OP ticket, prescription, lab report or bill for this visit."
          actionLabel="Add documents"
          onAction={onAdd}
        />
      )}
    </View>
  );
}

// ----------------------------------------------------------------- Medicines
function MedicineCard({ m, onChanged }: { m: Medicine; onChanged: () => void }) {
  const db = useDb();
  const router = useRouter();
  let slots: string[] = [];
  try {
    slots = JSON.parse(m.slots) as string[];
  } catch {
    slots = [];
  }
  const when = m.isSos
    ? 'As needed'
    : slots
        .map((s) => (s in SLOT_LABEL ? SLOT_LABEL[s as keyof typeof SLOT_LABEL] : s))
        .join(' · ');
  const food = foodText(m.foodTiming);
  const remove = async () => {
    if (
      !(await confirmAsync(
        `Delete ${m.name}?`,
        'Its reminders stop. You can undo right after.',
        'Delete',
        true,
      ))
    )
      return;
    await deleteMedicine(db, m.id);
    await rescheduleDoseNotifications(db);
    onChanged();
    toast.withAction(`${m.name} deleted`, 'Undo', () => {
      void restoreMedicine(db, m.id).then(() => rescheduleDoseNotifications(db));
    });
  };
  return (
    <Card className="gap-2">
      <View className="flex-row items-start justify-between gap-2">
        <View className="flex-1">
          <Text className="text-lg font-semibold text-neutral-900 dark:text-neutral-50">
            {m.name}
          </Text>
          {m.genericName ? <Text className="text-sm text-neutral-500">{m.genericName}</Text> : null}
        </View>
        <View
          className={`rounded-full px-3 py-1 ${m.status === 'active' ? 'bg-green-100 dark:bg-green-900' : 'bg-neutral-200 dark:bg-neutral-700'}`}
        >
          <Text className="text-sm font-medium text-neutral-800 dark:text-neutral-100">
            {m.status === 'active' ? 'Taking' : m.status}
          </Text>
        </View>
      </View>
      <Text className="text-base text-neutral-700 dark:text-neutral-300">
        {[m.strength, m.doseAmount ? `${m.doseAmount} each time` : null, m.frequencyPattern]
          .filter(Boolean)
          .join(' · ')}
      </Text>
      {when || food ? (
        <Text className="text-base text-neutral-700 dark:text-neutral-300">
          {[when, food].filter(Boolean).join(' · ')}
        </Text>
      ) : null}
      <Text className="text-sm text-neutral-500">
        {[
          m.startDate ? `From ${formatDisplayDate(m.startDate)}` : null,
          m.endDate ? `until ${formatDisplayDate(m.endDate)}` : m.isOngoing ? 'ongoing' : null,
          m.stockCount !== null ? `${m.stockCount} left` : null,
        ]
          .filter(Boolean)
          .join(' · ')}
      </Text>
      {m.instructions ? (
        <Text className="text-sm text-neutral-600 dark:text-neutral-400">{m.instructions}</Text>
      ) : null}
      <View className="flex-row gap-2">
        <View className="flex-1">
          <Button
            title="Edit"
            icon={Pencil}
            variant="secondary"
            fullWidth
            onPress={() => router.push(`/carevault/medicine/${m.id}`)}
          />
        </View>
        <View className="flex-1">
          <Button
            title="Delete"
            icon={Trash2}
            variant="ghost"
            fullWidth
            onPress={() => void remove()}
          />
        </View>
      </View>
    </Card>
  );
}

export function MedicinesTab({
  visitId,
  profileId,
  onChanged,
}: {
  visitId: string;
  profileId: string;
  onChanged?: () => void;
}) {
  const router = useRouter();
  const meds = useDbQuery((d) => listMedicinesForVisit(d, visitId), [visitId]);
  const list = meds.data ?? [];
  const add = () => router.push({ pathname: '/carevault/medicine/new', params: { visitId } });
  return (
    <View className="gap-3">
      <FetchMedicines
        visitId={visitId}
        profileId={profileId}
        existing={list.map((m) => m.name)}
        onSaved={() => {
          meds.refresh();
          onChanged?.();
        }}
      />
      {list.length === 0 ? (
        <Empty
          icon={Pill}
          title="No medicines from this visit"
          body="Add the medicines the doctor prescribed, or read a prescription with smart reading."
          actionLabel="Add a medicine"
          onAction={add}
        />
      ) : (
        <>
          {list.map((m) => (
            <MedicineCard key={m.id} m={m} onChanged={meds.refresh} />
          ))}
          <Button title="Add a medicine" icon={Pill} variant="secondary" fullWidth onPress={add} />
        </>
      )}
      <Text className="text-center text-xs text-neutral-500">
        Always follow your doctor’s instructions. Check every medicine against your prescription.
      </Text>
    </View>
  );
}

// ---------------------------------------------------------------------- Labs
export function LabsTab({ visitId, visitDate }: { visitId: string; visitDate: string }) {
  const router = useRouter();
  const labs = useDbQuery((d) => listLabValuesForVisit(d, visitId), [visitId]);
  const list = labs.data ?? [];
  const add = () => router.push({ pathname: '/carevault/labs/new', params: { visitId, date: visitDate } });
  return (
    <View className="gap-3">
      {list.length === 0 ? (
        <Empty
          icon={FlaskConical}
          title="No lab results from this visit"
          body="Add a value by hand or read a lab report with smart reading."
          actionLabel="Add a lab value"
          onAction={add}
        />
      ) : (
        <>
          <ExplainButton
            label="Explain these results"
            question="Explain these lab results from this visit in simple words."
            context={list
              .map(
                (l) =>
                  `${l.testNameRaw}: ${l.valueNumeric ?? l.valueText ?? ''} ${l.unit ?? ''} (report range ${l.refText ?? `${l.refLow ?? ''}-${l.refHigh ?? ''}`}, ${l.flag})`,
              )
              .join('\n')}
          />
          {list.map((l) => (
            <Pressable
              key={l.id}
              accessibilityRole="button"
              onPress={() =>
                router.push({
                  pathname: '/carevault/labs/[code]',
                  params: { code: l.testCode ?? `raw:${l.testNameRaw.toLowerCase()}` },
                })
              }
              className="min-h-16 flex-row items-center justify-between gap-3 rounded-card border border-neutral-200 bg-white px-4 py-3 dark:border-neutral-800 dark:bg-neutral-900"
            >
              <View className="flex-1">
                <Text className="text-base font-semibold text-neutral-900 dark:text-neutral-50">
                  {l.testNameRaw}
                </Text>
                <Text className="text-lg font-bold text-neutral-900 dark:text-neutral-50">
                  {l.valueNumeric ?? l.valueText}{' '}
                  <Text className="text-sm font-normal text-neutral-500">{l.unit ?? ''}</Text>
                </Text>
                {l.refText || l.refLow !== null || l.refHigh !== null ? (
                  <Text className="text-xs text-neutral-500">
                    Report range: {l.refText ?? `${l.refLow ?? ''} – ${l.refHigh ?? ''}`}
                  </Text>
                ) : null}
              </View>
              <FlagBadge flag={l.flag} />
            </Pressable>
          ))}
          <Button
            title="Add a lab value"
            icon={FlaskConical}
            variant="secondary"
            fullWidth
            onPress={add}
          />
        </>
      )}
    </View>
  );
}

// ---------------------------------------------------------------------- Voice
export function VoiceTab({ visitId }: { visitId: string }) {
  return <VoiceNotesSection visitId={visitId} />;
}

// ---------------------------------------------------------------------- Costs
export function CostsTab({ d, onEdit }: { d: VisitDetail; onEdit: () => void }) {
  const total = sumPaise(d.expenses.map((e) => e.amount));
  if (d.expenses.length === 0) {
    return (
      <Empty
        icon={Wallet}
        title="No expenses recorded"
        body="Add the consultation, medicine, lab or other costs for this visit."
        actionLabel="Add expenses"
        onAction={onEdit}
      />
    );
  }
  const byCat = new Map<string, number>();
  for (const e of d.expenses) byCat.set(e.category, (byCat.get(e.category) ?? 0) + e.amount);
  const rows = [...byCat.entries()].sort((a, b) => b[1] - a[1]);
  return (
    <View className="gap-3">
      <Card className="gap-1">
        <Text className="text-sm text-neutral-500">Total spent</Text>
        <Text
          className="text-3xl font-bold text-neutral-900 dark:text-neutral-50"
          accessibilityLabel={`Total ${formatRupees(total)}`}
        >
          {formatRupees(total)}
        </Text>
      </Card>
      <Card className="gap-3">
        {rows.map(([cat, paise]) => (
          <View key={cat} className="gap-1">
            <View className="flex-row justify-between">
              <Text className="text-base text-neutral-800 dark:text-neutral-200">
                {EXPENSE_CATEGORY_LABEL[cat as keyof typeof EXPENSE_CATEGORY_LABEL] ?? cat}
              </Text>
              <Text className="text-base font-semibold text-neutral-900 dark:text-neutral-50">
                {formatRupees(paise)}
              </Text>
            </View>
            <View className="h-2 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-700">
              <View
                className="h-2 rounded-full bg-accent"
                style={{ width: `${Math.max(4, Math.round((paise / (total || 1)) * 100))}%` }}
              />
            </View>
          </View>
        ))}
      </Card>
      <Button title="Edit expenses" icon={Pencil} variant="secondary" fullWidth onPress={onEdit} />
    </View>
  );
}
