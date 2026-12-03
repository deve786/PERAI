import { Send } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { Text, TextInput } from '@cv/components/ui/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { aiBackendConfigured } from '@cv/features/ai/config';
import { useAiSettings } from '@cv/features/ai/useAiSettings';
import { setSetting } from '@cv/features/settings/queries';

import { Button, Chip, useThemeColors } from '@cv/components/ui';
import { useDb } from '@cv/db/DbProvider';
import type { ChatMessage } from '@cv/db/schema';
import { useDbQuery } from '@cv/db/useDbQuery';
import type { WireMessage } from '@shared/assistant-protocol';
import {
  addMessage,
  createThread,
  getThread,
  listMessages,
} from '@cv/features/assistant/chatQueries';
import { EmergencyCard } from '@cv/features/assistant/components/EmergencyCard';
import { MessageView } from '@cv/features/assistant/components/MessageView';
import { detectEmergency } from '@cv/features/assistant/emergency';
import {
  cacheExplanation,
  explainCacheKey,
  getCachedExplanation,
} from '@cv/features/assistant/explainCache';
import { runQuestion } from '@cv/features/assistant/runner';
import { buildSuggestions, loadSuggestionFacts } from '@cv/features/assistant/suggestions';
import { AssistantError, fetchAssistantUsage, sendStreaming } from '@cv/features/assistant/transport';
import { useCurrentProfile } from '@cv/features/profiles/hooks';
import { todayIso } from '@cv/lib/dates';
import { useIsOnline } from '@cv/lib/network';
import { strings } from '@cv/lib/strings';

const ERRORS: Record<AssistantError['code'], string> = {
  offline: strings.assistant.offline,
  unauthorized: 'Could not sign in to the assistant. Try again.',
  daily_limit: strings.assistant.dailyLimit,
  not_configured: 'The assistant is not set up on the server yet.',
  server: 'The assistant could not answer. Tap retry.',
};

/** Builds the wire history from stored messages: previous questions and final answers only. */
function wireHistory(messages: ChatMessage[]): WireMessage[] {
  const out: WireMessage[] = [];
  for (const m of messages) {
    if (m.role === 'user') out.push({ role: 'user', text: m.content });
    else if (m.role === 'assistant' && !m.error)
      out.push({ role: 'assistant', text: m.content, tool_calls: [], provider_parts: null });
  }
  return out.slice(-10);
}

export interface ChatViewProps {
  /** Existing thread id, or 'new'. */
  threadId: string;
  q?: string;
  context?: string;
  explain?: string;
  /** Inside the bottom-tab screen the tab bar already covers the safe area. */
  inTab?: boolean;
}

export function ChatView(params: ChatViewProps) {
  const db = useDb();
  const ai = useAiSettings();
  const consentNeeded = ai.loaded && !ai.enabled;
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const online = useIsOnline();
  const profile = useCurrentProfile();
  const pid = profile?.id ?? '';
  const [threadId, setThreadId] = useState<string | null>(
    params.threadId === 'new' ? null : params.threadId,
  );
  const [input, setInput] = useState(params.q ?? '');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [streaming, setStreaming] = useState('');
  const [left, setLeft] = useState<number | null>(null);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const autoAsked = useRef(false);

  const thread = useDbQuery(
    (d) => (threadId ? getThread(d, threadId) : Promise.resolve(null)),
    [threadId],
  );
  const messages = useDbQuery(
    (d) => (threadId ? listMessages(d, threadId) : Promise.resolve([] as ChatMessage[])),
    [threadId],
  );
  const facts = useDbQuery((d) => loadSuggestionFacts(d, pid), [pid]);
  const suggestions = useMemo(() => (facts.data ? buildSuggestions(facts.data) : []), [facts.data]);

  useEffect(() => {
    void fetchAssistantUsage().then((u) => u && setLeft(Math.max(0, u.limit - u.used)));
  }, []);

  const ask = async (question: string, opts: { regenerate?: boolean } = {}) => {
    const q = question.trim();
    if (!q || busy || !profile) return;
    setInput('');
    let tid = threadId;
    if (!tid) {
      tid = await createThread(db, profile.id, q);
      setThreadId(tid);
    }
    if (!opts.regenerate) await addMessage(db, tid, { role: 'user', content: q });

    // 1. Emergencies: local, instant, never sent to the AI.
    const emergency = detectEmergency(q);
    if (emergency) {
      await addMessage(db, tid, { role: 'system_notice', content: `emergency:${emergency}` });
      messages.refresh();
      return;
    }
    // 2. Explanations of general terms are cached on the phone.
    const cacheKey = params.explain ? explainCacheKey(params.explain) : null;
    if (cacheKey && !opts.regenerate) {
      const cached = await getCachedExplanation(db, cacheKey);
      if (cached) {
        await addMessage(db, tid, { role: 'assistant', content: cached, citations: [] });
        messages.refresh();
        return;
      }
    }
    if (!online) {
      await addMessage(db, tid, { role: 'system_notice', content: strings.assistant.offline });
      messages.refresh();
      return;
    }

    setBusy(true);
    setStreaming('');
    const before = await listMessages(db, tid);
    try {
      const out = await runQuestion({
        question: q,
        history: wireHistory(before.slice(0, opts.regenerate ? before.length : -1)),
        ctx: { db, profileId: profile.id },
        profile: { name: profile.name, phone: profile.phone },
        transport: sendStreaming,
        today: todayIso(),
        context: params.context ?? null,
        onStatus: setStatus,
        onDelta: (t) => setStreaming((s) => s + t),
      });
      for (const t of out.tools)
        await addMessage(db, tid, {
          role: 'tool',
          content: '',
          toolName: t.name,
          toolArgs: t.args,
          toolResult: t.result,
        });
      await addMessage(db, tid, {
        role: 'assistant',
        content: out.text,
        citations: out.citations,
        model: out.model,
        tokensIn: out.tokensIn,
        tokensOut: out.tokensOut,
        error: out.hadInvalid ? 'Some sources could not be checked and were removed' : null,
      });
      if (cacheKey && out.tools.length === 0 && out.text)
        await cacheExplanation(db, cacheKey, out.text);
      if (out.turnsLeft !== null) setLeft(out.turnsLeft);
    } catch (e) {
      const code = e instanceof AssistantError ? e.code : 'server';
      await addMessage(db, tid, {
        role: 'assistant',
        content: streaming,
        citations: [],
        error: ERRORS[code],
      });
    } finally {
      setBusy(false);
      setStatus('');
      setStreaming('');
      messages.refresh();
      setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 100);
    }
  };

  // "Explain this" / suggestion links open with a question ready: ask it once.
  useEffect(() => {
    if (params.q && params.explain && !autoAsked.current && profile) {
      autoAsked.current = true;
      void ask(params.q);
    }
  });

  const list = messages.data ?? [];
  const lastUser = [...list].reverse().find((m) => m.role === 'user');

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      className="flex-1 bg-neutral-50 dark:bg-neutral-950"
    >
      <View className="flex-row items-center gap-2 border-b border-neutral-200 px-4 py-2 dark:border-neutral-800">
        <Text className="text-sm text-neutral-600 dark:text-neutral-400">
          Searching the records of
        </Text>
        <Chip small label={profile?.name ?? ''} selected />
        {thread.data ? (
          <Text numberOfLines={1} className="flex-1 text-right text-xs text-neutral-500">
            {thread.data.title}
          </Text>
        ) : null}
      </View>

      <ScrollView
        ref={scroll}
        contentContainerClassName="gap-3 p-4"
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}
      >
        {list.length === 0 && !busy ? (
          <View className="gap-3">
            <Text className="text-lg font-semibold text-neutral-900 dark:text-neutral-50">
              {strings.assistant.emptyTitle}
            </Text>
            <Text className="text-base text-neutral-600 dark:text-neutral-400">
              {strings.assistant.emptyBody}
            </Text>
            {suggestions.map((s) => (
              <Pressable
                key={s}
                accessibilityRole="button"
                onPress={() => void ask(s)}
                className="min-h-12 justify-center rounded-card border border-accent px-4 py-2"
              >
                <Text className="text-base text-accent">{s}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        {list.map((m, i) => {
          if (m.role === 'system_notice' && m.content.startsWith('emergency:'))
            return <EmergencyCard key={m.id} profileId={pid} />;
          if (m.role === 'tool') return null;
          // Tool rows between the previous user message and this answer feed the inline chart.
          const prevUser = list
            .slice(0, i)
            .map((x) => x.role)
            .lastIndexOf('user');
          const tools = list.slice(prevUser + 1, i).filter((x) => x.role === 'tool');
          const isLast = m.role === 'assistant' && i === list.length - 1;
          return (
            <MessageView
              key={m.id}
              message={m}
              tools={tools}
              onRegenerate={
                isLast && lastUser
                  ? () => void ask(lastUser.content, { regenerate: true })
                  : undefined
              }
            />
          );
        })}

        {busy ? (
          <View className="gap-1 self-start rounded-card border border-neutral-200 bg-white px-4 py-3 dark:border-neutral-800 dark:bg-neutral-900">
            <Text className="text-sm italic text-neutral-500" accessibilityLiveRegion="polite">
              {status}
            </Text>
            {streaming ? (
              <Text className="text-base text-neutral-900 dark:text-neutral-50">
                {streaming.replace(/\[\[[a-z_]+:[A-Za-z0-9_-]+\]\]/g, '')}
              </Text>
            ) : null}
          </View>
        ) : null}
      </ScrollView>

      {consentNeeded ? <ConsentCard onDone={ai.setEnabled} /> : null}
      {!online ? (
        <Text className="px-4 text-center text-sm text-amber-700">{strings.assistant.offline}</Text>
      ) : null}
      {consentNeeded ? null : (
        <View
          className="gap-1 border-t border-neutral-200 px-3 pt-2 dark:border-neutral-800"
          style={{ paddingBottom: params.inTab ? 8 : insets.bottom + 8 }}
        >
          <View className="flex-row items-end gap-2">
            <TextInput
              accessibilityLabel="Ask about your records"
              placeholder={strings.assistant.placeholder}
              placeholderTextColor={colors.muted}
              value={input}
              onChangeText={setInput}
              multiline
              className="max-h-32 min-h-12 flex-1 rounded-field border border-neutral-300 bg-white px-3 py-2 text-base text-neutral-900 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-50"
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Send"
              disabled={busy || !input.trim()}
              onPress={() => void ask(input)}
              className={`h-12 w-12 items-center justify-center rounded-full ${busy || !input.trim() ? 'bg-neutral-300 dark:bg-neutral-700' : 'bg-accent'}`}
            >
              <Send size={20} color="#FFFFFF" />
            </Pressable>
          </View>
          <Text className="text-center text-xs text-neutral-500">
            {strings.assistant.disclaimer}
            {left !== null ? ` · ${strings.assistant.left(left)}` : ''}
          </Text>
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

/** One-time consent: Ask sends redacted snippets of your records to the AI service. */
function ConsentCard({ onDone }: { onDone: (on: boolean) => Promise<void> }) {
  const db = useDb();
  const configured = aiBackendConfigured();
  return (
    <View className="m-4 gap-3 rounded-card border border-accent bg-accent-soft p-4 dark:bg-neutral-900">
      <Text className="text-lg font-semibold text-neutral-900 dark:text-neutral-50">
        Before you ask
      </Text>
      <Text className="text-base text-neutral-700 dark:text-neutral-300">
        {configured
          ? 'Ask looks up your records on this phone and sends only the matching rows, with your name, phone, e-mail, address and ID numbers hidden, to an AI service to write the answer. Nothing is stored on the server. You can turn this off any time in Settings → Smart reading.'
          : 'Ask is not set up in this build yet.'}
      </Text>
      {configured ? (
        <Button
          title="Turn on Ask"
          fullWidth
          onPress={async () => {
            await setSetting(db, 'assistant_enabled', 'true');
            await onDone(true);
          }}
        />
      ) : null}
    </View>
  );
}
