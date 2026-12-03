import { useRouter } from 'expo-router';
import { Sparkles } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { Button, Card } from '@cv/components/ui';
import { useDb } from '@cv/db/DbProvider';
import type { DocumentRow } from '@cv/db/schema';
import { useDbQuery } from '@cv/db/useDbQuery';
import { AiStatusChip } from '@cv/features/ai/components/AiStatusChip';
import { aiBackendConfigured } from '@cv/features/ai/config';
import { friendlyError } from '@cv/features/ai/jobPlan';
import { enqueueJob, jobsForVisit } from '@cv/features/ai/queries';
import { useAiRunState } from '@cv/features/ai/runState';
import { useAiSettings } from '@cv/features/ai/useAiSettings';
import { FlagBadge } from '@cv/features/labs/components/FlagBadge';
import { listLabValuesForVisit } from '@cv/features/labs/queries';
import { listMedicinesForVisit } from '@cv/features/medicines/queries';
import { DOC_TYPE_META } from '@cv/lib/docTypes';
import { strings } from '@cv/lib/strings';
import { ExplainButton } from '@cv/features/assistant/ExplainButton';

/** Per-document AI status (chip) and a "Read with AI" button for documents not read yet. */
export function VisitAiStatus({
  visitId,
  documents,
}: {
  visitId: string;
  documents: DocumentRow[];
}) {
  const db = useDb();
  const ai = useAiSettings();
  const jobs = useDbQuery((d) => jobsForVisit(d, visitId), [visitId]);
  const map = jobs.data;
  if (!ai.enabled || !aiBackendConfigured() || !map) return null;

  const rows = documents
    .filter((d) => d.mimeType !== 'application/pdf' || d.ocrText)
    .map((d) => ({ doc: d, entry: map.get(d.id) }));
  if (rows.length === 0) return null;

  return (
    <View className="gap-2">
      {rows.map(({ doc, entry }) => {
        const live = entry && entry.job.status !== 'cancelled';
        return (
          <View key={doc.id} className="flex-row items-center justify-between gap-3">
            <Text className="flex-1 text-base text-neutral-700 dark:text-neutral-300">
              {DOC_TYPE_META[doc.type].label}
            </Text>
            {live ? (
              <View className="items-end gap-1">
                <AiStatusChip job={entry.job} reviewed={entry.reviewed} />
                {entry.job.status === 'failed' ? (
                  <Text className="max-w-64 text-right text-xs text-neutral-500 dark:text-neutral-400">
                    {friendlyError(entry.job.lastError)}
                    {entry.job.lastError ? `\n(${entry.job.lastError})` : ''}
                  </Text>
                ) : null}
              </View>
            ) : (
              <Button
                title={strings.ai.readWithAi}
                icon={Sparkles}
                variant="secondary"
                onPress={() =>
                  void enqueueJob(db, doc.id).then(() => useAiRunState.getState().bump())
                }
              />
            )}
          </View>
        );
      })}
    </View>
  );
}

export function VisitMedicines({ visitId }: { visitId: string }) {
  const router = useRouter();
  const meds = useDbQuery((d) => listMedicinesForVisit(d, visitId), [visitId]);
  const list = meds.data ?? [];
  if (list.length === 0) return null;
  return (
    <View className="gap-1.5">
      <Text
        accessibilityRole="header"
        className="text-lg font-semibold text-neutral-900 dark:text-neutral-50"
      >
        Medicines from this visit
      </Text>
      <Card className="gap-1">
        {list.map((m) => (
          <Pressable
            key={m.id}
            accessibilityRole="button"
            onPress={() => router.push(`/carevault/medicine/${m.id}`)}
            className="min-h-12 justify-center"
          >
            <Text className="text-base font-medium text-neutral-900 dark:text-neutral-50">
              {m.name}
            </Text>
            <Text className="text-sm text-neutral-500">
              {[
                m.strength,
                m.frequencyPattern,
                m.isSos ? 'As needed' : null,
                m.status !== 'active' ? m.status : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          </Pressable>
        ))}
      </Card>
    </View>
  );
}

export function VisitLabs({ visitId }: { visitId: string }) {
  const router = useRouter();
  const labs = useDbQuery((d) => listLabValuesForVisit(d, visitId), [visitId]);
  const list = labs.data ?? [];
  if (list.length === 0) return null;
  return (
    <View className="gap-1.5">
      <Text
        accessibilityRole="header"
        className="text-lg font-semibold text-neutral-900 dark:text-neutral-50"
      >
        Lab results
      </Text>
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
      <Card className="gap-1">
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
            className="min-h-12 flex-row items-center justify-between"
          >
            <View className="flex-1">
              <Text className="text-base font-medium text-neutral-900 dark:text-neutral-50">
                {l.testNameRaw}
              </Text>
              <Text className="text-sm text-neutral-500">
                {l.valueNumeric ?? l.valueText} {l.unit ?? ''}
              </Text>
            </View>
            <FlagBadge flag={l.flag} />
          </Pressable>
        ))}
      </Card>
    </View>
  );
}
