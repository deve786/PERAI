// Supabase Edge Function: assistant (LLM proxy for the on-phone tool loop).
// The app runs every tool on the phone and sends only redacted results. This function never
// stores or logs message text, tool results or answers — only metadata (user, model, tokens, latency).
import { createClient } from 'jsr:@supabase/supabase-js@2';

import {
  addGeminiChunk,
  emptyTurn,
  geminiTools,
  splitSse,
  toGeminiContents,
  type GeminiTurn,
} from './shared/assistant-gemini.ts';
import { assistantSystemPrompt, TASK_PROMPTS } from './shared/assistant-prompt.ts';
import {
  ASSISTANT_DAILY_TURNS,
  assistantRequestSchema,
  HISTORY_LIMIT,
  type AssistantReply,
  type WireMessage,
} from './shared/assistant-protocol.ts';
import { MAX_TOOL_ROUNDS, toolDefinitions } from './shared/assistant-tools.ts';

const TIMEOUT_MS = 40_000;
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** Last N messages, never starting with an orphan tool result or tool call. */
function trimHistory(messages: WireMessage[]): WireMessage[] {
  const tail = messages.slice(-HISTORY_LIMIT);
  const firstUser = tail.findIndex((m) => m.role === 'user');
  if (firstUser > 0) return tail.slice(firstUser);
  if (firstUser === -1) {
    // Long tool loop: keep the last user question plus everything after it.
    const lastUser = messages.map((m) => m.role).lastIndexOf('user');
    return lastUser >= 0 ? messages.slice(lastUser) : tail;
  }
  return tail;
}

class ProviderError extends Error {
  constructor(
    public status: number,
    public kind: string,
    public detail: string,
  ) {
    super(`llm_http_${status}`);
  }
}

async function providerError(res: Response): Promise<ProviderError> {
  let kind = '';
  let detail = '';
  try {
    const j = (await res.json()) as {
      error?: { status?: string; code?: string | number; message?: string };
    };
    kind = String(j.error?.status ?? j.error?.code ?? '');
    detail = String(j.error?.message ?? '').slice(0, 200);
  } catch {
    // not JSON
  }
  return new ProviderError(res.status, kind, detail);
}

Deno.serve(async (req) => {
  const started = Date.now();
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });
  const url = Deno.env.get('SUPABASE_URL')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const apiKey = Deno.env.get('GEMINI_API_KEY');
  const model = Deno.env.get('ASSISTANT_MODEL') ?? 'gemini-3.8-flash';
  const dailyLimit = Number(Deno.env.get('ASSISTANT_DAILY_TURNS') ?? ASSISTANT_DAILY_TURNS);

  const userClient = createClient(url, anonKey, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  const { data: userData } = await userClient.auth.getUser();
  const userId = userData.user?.id;
  if (!userId) return json(401, { error: 'unauthorized' });
  const admin = createClient(url, serviceKey);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json(400, { error: 'invalid_json' });
  }
  if ((body as { usage?: boolean } | null)?.usage === true) {
    const { data } = await admin
      .from('assistant_usage')
      .select('turns')
      .eq('user_id', userId)
      .eq('day', new Date().toISOString().slice(0, 10))
      .maybeSingle();
    return json(200, { used: (data as { turns?: number } | null)?.turns ?? 0, limit: dailyLimit });
  }
  const parsed = assistantRequestSchema.safeParse(body);
  if (!parsed.success) return json(400, { error: 'invalid_request' });
  const r = parsed.data;
  if (!apiKey) return json(400, { error: 'provider_not_configured' });

  // Quota: once per question (round 0).
  let turnsUsed: number | null = null;
  if (r.round === 0) {
    const { data: q, error } = await admin
      .rpc('consume_assistant_turn', { p_user: userId, p_limit: dailyLimit })
      .single<{ allowed: boolean; used: number }>();
    if (error || !q) return json(500, { error: 'quota_error' });
    if (!q.allowed) return json(429, { error: 'daily_limit', used: q.used, limit: dailyLimit });
    turnsUsed = q.used;
  }
  const turnsLeft = turnsUsed === null ? null : Math.max(0, dailyLimit - turnsUsed);

  const isTask = r.task !== 'chat';
  const system = isTask
    ? TASK_PROMPTS[r.task as keyof typeof TASK_PROMPTS]
    : assistantSystemPrompt(r.today);
  const geminiBody: Record<string, unknown> = {
    systemInstruction: { parts: [{ text: system }] },
    contents: toGeminiContents(isTask ? r.messages.slice(-1) : trimHistory(r.messages), r.context),
    generationConfig: {
      temperature: 0.2,
      maxOutputTokens: 2048,
      ...(isTask && r.task !== 'summarise_note' ? { responseMimeType: 'application/json' } : {}),
    },
  };
  if (!isTask) {
    geminiBody.tools = geminiTools(toolDefinitions());
    // After the last allowed round the model must answer with what it has.
    if (r.round >= MAX_TOOL_ROUNDS)
      geminiBody.toolConfig = { functionCallingConfig: { mode: 'NONE' } };
  }

  const base = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}`;
  const headers = { 'content-type': 'application/json', 'x-goog-api-key': apiKey };
  const reply = (t: GeminiTurn): AssistantReply => ({
    text: t.text,
    tool_calls: t.toolCalls,
    provider_parts: t.parts,
    model,
    tokens_in: t.tokensIn,
    tokens_out: t.tokensOut,
    turns_left: turnsLeft,
  });
  const fail = async (e: unknown) => {
    if (r.round === 0)
      await admin.rpc('refund_assistant_turn', { p_user: userId }).then(
        () => undefined,
        () => undefined,
      );
    const pe = e instanceof ProviderError ? e : null;
    const info = {
      error: 'model_error',
      status: pe?.status ?? null,
      kind: pe?.kind ?? (e instanceof Error ? e.name : null),
      message: pe ? pe.detail : e instanceof Error ? e.message.slice(0, 200) : '',
    };
    console.log(
      JSON.stringify({
        user: userId,
        fn: 'assistant',
        model,
        round: r.round,
        ...info,
        latency_ms: Date.now() - started,
      }),
    );
    await admin
      .from('ai_error_log')
      .insert({
        provider: 'gemini',
        model,
        error: `assistant:${info.error}`,
        provider_status: info.status,
        provider_kind: info.kind,
        provider_message: info.message,
      })
      .then(
        () => undefined,
        () => undefined,
      );
    return info;
  };
  const logDone = (t: GeminiTurn) =>
    console.log(
      JSON.stringify({
        user: userId,
        fn: 'assistant',
        model,
        round: r.round,
        task: r.task,
        tool_calls: t.toolCalls.length,
        tokens_in: t.tokensIn,
        tokens_out: t.tokensOut,
        latency_ms: Date.now() - started,
      }),
    );

  // Non-streaming (fallback, and small tasks)
  if (!r.stream || isTask) {
    try {
      const res = await fetch(`${base}:generateContent`, {
        method: 'POST',
        headers,
        body: JSON.stringify(geminiBody),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) throw await providerError(res);
      const t = emptyTurn();
      addGeminiChunk(t, await res.json());
      logDone(t);
      return json(200, reply(t));
    } catch (e) {
      return json(502, await fail(e));
    }
  }

  // Streaming: forward text deltas as SSE, finish with a "done" event carrying the full reply.
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) =>
        controller.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      try {
        const res = await fetch(`${base}:streamGenerateContent?alt=sse`, {
          method: 'POST',
          headers,
          body: JSON.stringify(geminiBody),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (!res.ok || !res.body) throw await providerError(res);
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        const t = emptyTurn();
        let buf = '';
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          const { events, rest } = splitSse(buf);
          buf = rest;
          for (const ev of events) {
            const { textDelta } = addGeminiChunk(t, JSON.parse(ev));
            if (textDelta) send('delta', { text: textDelta });
          }
        }
        logDone(t);
        send('done', reply(t));
      } catch (e) {
        send('error', await fail(e));
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, {
    headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' },
  });
});
