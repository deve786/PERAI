import { useEffect, useState } from 'react';
import { BookOpen, CheckCircle2, Circle } from 'lucide-react-native';
import { Switch, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { Button, Screen } from '@cv/components/ui';
import { useDbQuery } from '@cv/db/useDbQuery';
import { fetchAssistantUsage } from '@cv/features/assistant/transport';
import { getSetting, setSetting } from '@cv/features/settings/queries';
import { useDb } from '@cv/db/DbProvider';
import { queueOldDocuments, unreadDocumentIds } from '@cv/features/ai/queries';
import { useAiRunState } from '@cv/features/ai/runState';
import { confirmAsync } from '@cv/lib/confirm';
import { toast } from '@cv/store/toast';
import { ACTIVE_PROVIDERS, MODEL_CATALOG, PROVIDER_LABEL } from '@shared/models';
import { fetchServerModels, testModel, type ServerModels } from '@cv/features/ai/apiClient';
import { friendlyError } from '@cv/features/ai/jobPlan';
import { aiBackendConfigured, DAILY_LIMIT } from '@cv/features/ai/config';
import {
  fetchServerUsage,
  formatTokens,
  localUsage,
  onlyOffered,
  totalsByProvider,
  type UsageRow,
} from '@cv/features/ai/usage';
import { getAccessToken } from '@cv/features/ai/session';
import { useAiSettings } from '@cv/features/ai/useAiSettings';
import { SettingsRow, SettingsSection } from '@cv/features/settings/components/SettingsRow';
import { strings } from '@cv/lib/strings';
import { isOnline } from '@cv/lib/network';

export default function AiSettingsScreen() {
  const ai = useAiSettings();
  const db = useDb();
  const configured = aiBackendConfigured();
  const [serverModels, setServerModels] = useState<ServerModels | null>(null);
  const [usage, setUsage] = useState<{ rows: UsageRow[]; source: 'server' | 'phone' } | null>(null);

  useEffect(() => {
    if (!configured || !ai.enabled) return;
    void (async () => {
      if (await isOnline()) {
        setServerModels(await fetchServerModels({ getToken: getAccessToken }));
        const rows = await fetchServerUsage();
        if (rows) {
          setUsage({ rows: onlyOffered(rows, ACTIVE_PROVIDERS), source: 'server' });
          return;
        }
      }
      setUsage({ rows: onlyOffered(await localUsage(db), ACTIVE_PROVIDERS), source: 'phone' });
    })();
  }, [configured, ai.enabled, db, ai.model]);

  const used = usage?.rows.reduce((n, r) => n + r.readsToday, 0) ?? null;
  const providerTotals = usage ? totalsByProvider(usage.rows) : [];

  const extra = useDbQuery(
    async (d) => ({
      assistant_enabled: (await getSetting(d, 'assistant_enabled')) === 'true',
      voice_transcription_enabled: (await getSetting(d, 'voice_transcription_enabled')) === 'true',
      include_chats_in_backup: (await getSetting(d, 'include_chats_in_backup')) === 'true',
    }),
    [],
  );
  const [assistantLeft, setAssistantLeft] = useState<number | null>(null);
  useEffect(() => {
    if (!configured || !ai.enabled) return;
    void fetchAssistantUsage().then((u) => u && setAssistantLeft(Math.max(0, u.limit - u.used)));
  }, [configured, ai.enabled]);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);
  const runTest = async () => {
    setTesting(true);
    setTestResult(null);
    const label =
      MODEL_CATALOG.find((m) => m.provider === ai.provider && m.id === ai.model)?.label ?? ai.model;
    const r = await testModel(ai.provider, ai.model, { getToken: getAccessToken });
    setTestResult(
      r.ok
        ? {
            ok: true,
            text: `${label} is working${r.latencyMs ? ` (${(r.latencyMs / 1000).toFixed(1)} s)` : ''}.`,
          }
        : {
            ok: false,
            text: `${label} failed. ${friendlyError(r.unreachable ? 'offline' : `server: ${r.detail ?? ''}`)}${r.detail ? `\n(${r.detail})` : ''}`,
          },
    );
    setTesting(false);
  };

  return (
    <Screen noTopInset>
      <Text className="text-base text-neutral-700 dark:text-neutral-300">{strings.ai.intro}</Text>

      <SettingsSection title={strings.ai.whatIsSent}>
        <View className="gap-2 px-4 py-3">
          <Text className="text-base text-neutral-700 dark:text-neutral-300">
            {strings.ai.sentBody}
          </Text>
          <Text className="text-base text-neutral-700 dark:text-neutral-300">
            {strings.ai.notStored}
          </Text>
        </View>
      </SettingsSection>

      {!configured ? (
        <Text className="text-base text-amber-700 dark:text-amber-400">
          {strings.ai.notConfigured}
        </Text>
      ) : null}

      <SettingsSection title={strings.ai.title}>
        <SettingsRow
          label={strings.ai.enable}
          right={
            <Switch
              accessibilityLabel={strings.ai.enable}
              disabled={!configured}
              value={ai.enabled}
              onValueChange={(v) => void ai.setEnabled(v)}
              trackColor={{ true: '#3E7A5A' }}
            />
          }
        />
        <SettingsRow
          label={strings.ai.sendImages}
          detail={strings.ai.sendImagesHint}
          right={
            <Switch
              accessibilityLabel={strings.ai.sendImages}
              disabled={!configured || !ai.enabled}
              value={ai.sendImages}
              onValueChange={(v) => void ai.setSendImages(v)}
              trackColor={{ true: '#3E7A5A' }}
            />
          }
        />
        {ai.enabled ? (
          <SettingsRow
            icon={BookOpen}
            label={strings.ai.readOld}
            onPress={async () => {
              const n = (await unreadDocumentIds(db)).length;
              if (n === 0) {
                toast.info('No unread documents.');
                return;
              }
              if (!(await confirmAsync(strings.ai.readOld, strings.ai.readOldBody(n), 'Read')))
                return;
              await queueOldDocuments(db);
              useAiRunState.getState().bump();
              toast.success(`${n} queued`);
            }}
          />
        ) : null}
        {ai.enabled && used !== null && usage?.source === 'server' ? (
          <SettingsRow label={strings.ai.readsLeft(Math.max(0, DAILY_LIMIT - used), DAILY_LIMIT)} />
        ) : null}
      </SettingsSection>

      {ai.enabled ? (
        <>
          {ACTIVE_PROVIDERS.map((p) => {
            const available = serverModels ? serverModels.providers[p] !== false : true;
            return (
              <SettingsSection key={p} title={`Model · ${PROVIDER_LABEL[p]}`}>
                {MODEL_CATALOG.filter((m) => m.provider === p).map((m) => {
                  const selected = ai.provider === m.provider && ai.model === m.id;
                  const offered = serverModels?.offered?.[m.provider];
                  const retired = !!offered && offered.length > 0 && !offered.includes(m.id);
                  return (
                    <SettingsRow
                      key={m.id}
                      icon={selected ? CheckCircle2 : Circle}
                      label={m.label}
                      detail={
                        !available
                          ? 'Not set up on the server yet'
                          : retired
                            ? 'Google no longer offers this model name. Choose another.'
                            : m.hint
                      }
                      onPress={
                        available
                          ? () => void ai.setModel(m.provider, m.id)
                          : () =>
                              toast.info('Ask whoever runs the server to add this provider’s key.')
                      }
                    />
                  );
                })}
              </SettingsSection>
            );
          })}

          <SettingsSection title="Ask and voice notes">
            {(['voice_transcription_enabled', 'include_chats_in_backup'] as const).map((k) => (
              <SettingsRow
                key={k}

                label={
                  k === 'voice_transcription_enabled'
                    ? strings.assistant.voice
                    : strings.assistant.chatsInBackup
                }

                detail={
                  k === 'voice_transcription_enabled' ? strings.assistant.voiceHint : undefined
                }

                right={
                  <Switch
                    accessibilityLabel={k}

                    value={extra.data?.[k] ?? false}

                    onValueChange={(v) =>
                      void setSetting(db, k, v ? 'true' : 'false').then(() => extra.refresh())
                    }

                    trackColor={{ true: '#3E7A5A' }}
                  />
                }
              />
            ))}

            {assistantLeft !== null ? (
              <SettingsRow label={strings.assistant.left(assistantLeft)} />
            ) : null}
          </SettingsSection>

          <SettingsSection title="Check the selected model">
            <View className="gap-3 p-4">
              <Text className="text-base text-neutral-700 dark:text-neutral-300">
                Sends a tiny test message (no personal data) to the model you selected and tells you
                if it works. It does not use a read.
              </Text>
              <Button
                title={testing ? 'Testing…' : 'Test model'}
                loading={testing}
                fullWidth
                onPress={() => void runTest()}
              />
              {testResult ? (
                <Text
                  className={`text-base ${testResult.ok ? 'text-green-700 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}
                >
                  {testResult.ok ? '✓ ' : '✗ '}
                  {testResult.text}
                </Text>
              ) : null}
            </View>
          </SettingsSection>

          <SettingsSection title="Usage">
            {usage === null ? (
              <SettingsRow label="Loading…" />
            ) : usage.rows.length === 0 ? (
              <SettingsRow label="No reads yet" />
            ) : (
              <>
                {providerTotals.map((t) => (
                  <SettingsRow
                    key={t.provider}
                    label={PROVIDER_LABEL[t.provider as keyof typeof PROVIDER_LABEL] ?? t.provider}
                    detail={`Today: ${t.readsToday} reads${usage.source === 'server' ? ` · ${formatTokens(t.inToday + t.outToday)} tokens` : ''}\nLast 30 days: ${t.readsMonth} reads${usage.source === 'server' ? ` · ${formatTokens(t.inMonth + t.outMonth)} tokens` : ''}`}
                  />
                ))}
                {usage.rows.map((r) => (
                  <SettingsRow
                    key={`${r.provider}:${r.model}`}
                    label={
                      MODEL_CATALOG.find((m) => m.provider === r.provider && m.id === r.model)
                        ?.label ?? r.model
                    }
                    detail={`Today ${r.readsToday} · 30 days ${r.readsMonth}${usage.source === 'server' ? ` · ${formatTokens(r.inMonth + r.outMonth)} tokens` : ''}`}
                  />
                ))}
                <View className="px-4 py-2">
                  <Text className="text-xs text-neutral-500 dark:text-neutral-400">
                    {usage.source === 'server'
                      ? 'Counted by the server (days in UTC). Tokens are what the model processed.'
                      : 'Counted on this phone (offline). Token counts come from the server.'}
                  </Text>
                </View>
              </>
            )}
          </SettingsSection>
        </>
      ) : null}
    </Screen>
  );
}
