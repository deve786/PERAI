// Supabase Edge Function: LLM proxy for reading hospital documents (Anthropic or Gemini).
// Privacy: the OCR text / image is held in memory for the request only. It is never stored and
// never logged — only metadata (user id, provider, model, doc type, token counts, latency).
import { createClient } from 'jsr:@supabase/supabase-js@2';

import {
  createProvider,
  availableProviders,
  listProviderModels,
  ProviderError,
  type ProviderKeys,
} from './provider.ts';
import { DEFAULT_MODEL, isAllowedModel, MODEL_CATALOG, type Provider } from './shared/models.ts';
import { InvalidModelOutputError, parseWithRepair } from './shared/parseWithRepair.ts';
import { buildUserMessage, SYSTEM_PROMPT } from './shared/prompt.ts';
import { parseRequestSchema } from './shared/schemas.ts';

const DAILY_LIMIT = 50;
const MINUTE_LIMIT = 10;
const MODEL_TIMEOUT_MS = 25_000;
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

Deno.serve(async (req) => {
  const started = Date.now();
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });

  const url = Deno.env.get('SUPABASE_URL')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const keys: ProviderKeys = {
    anthropic: Deno.env.get('ANTHROPIC_API_KEY'),
    gemini: Deno.env.get('GEMINI_API_KEY'),
  };
  // Server default when the app does not choose: LLM_PROVIDER / LLM_MODEL, else Claude Haiku.
  const defaultProvider = (Deno.env.get('LLM_PROVIDER') ?? DEFAULT_MODEL.provider) as Provider;
  const defaultModel = Deno.env.get('LLM_MODEL') ?? DEFAULT_MODEL.id;

  // 1. Who is calling? (anonymous Supabase user)
  const authHeader = req.headers.get('Authorization') ?? '';
  const userClient = createClient(url, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData } = await userClient.auth.getUser();
  const userId = userData.user?.id;
  if (!userId) return json(401, { error: 'unauthorized' });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json(400, { error: 'invalid_json' });
  }

  const admin = createClient(url, serviceKey);

  // 1b. "Which models can I use?" (no quota used)
  if ((body as { list_models?: boolean } | null)?.list_models === true) {
    const [anthropicModels, geminiModels] = await Promise.all([
      listProviderModels('anthropic', keys.anthropic),
      listProviderModels('gemini', keys.gemini),
    ]);
    // Remember what each provider offers, so retired / renamed models can be spotted.
    const rows = [
      ...(anthropicModels ?? []).map((m) => ({ provider: 'anthropic', model: m })),
      ...(geminiModels ?? []).map((m) => ({ provider: 'gemini', model: m })),
    ];
    if (rows.length) {
      const now = new Date().toISOString();
      await admin
        .from('provider_models')
        .upsert(rows.map((r) => ({ ...r, seen_at: now })))
        .then(
          () => undefined,
          () => undefined,
        );
    }
    return json(200, {
      providers: availableProviders(keys),
      // Ids each provider offers right now (null = could not be read).
      offered: { anthropic: anthropicModels, gemini: geminiModels },
      models: MODEL_CATALOG,
      default: { provider: defaultProvider, model: defaultModel },
    });
  }

  // 1c. "Is this model working?" (Settings → Test model). Sends no user data; uses no read.
  const testBody = body as { test_model?: boolean; provider?: string; model?: string } | null;
  if (testBody?.test_model === true) {
    const tp = testBody.provider ?? '';
    const tm = testBody.model ?? '';
    if (!isAllowedModel(tp, tm)) return json(400, { error: 'invalid_model' });
    const tllm = createProvider(tp as Provider, tm, keys);
    if (!tllm)
      return json(200, {
        ok: false,
        provider: tp,
        model: tm,
        error: 'provider_not_configured',
        message: 'No API key is set on the server for this provider.',
      });
    const t0 = Date.now();
    try {
      await tllm.ping(15_000);
      return json(200, { ok: true, provider: tp, model: tm, latency_ms: Date.now() - t0 });
    } catch (e) {
      const pe = e instanceof ProviderError ? e : null;
      const message = pe
        ? pe.detail
        : e instanceof Error
          ? `${e.name}: ${e.message}`.slice(0, 200)
          : String(e).slice(0, 200);
      const info = {
        ok: false,
        provider: tp,
        model: tm,
        error: 'model_error',
        status: pe?.status ?? null,
        kind: pe?.kind ?? (e instanceof Error ? e.name : null),
        message,
      };
      await admin
        .from('ai_error_log')
        .insert({
          provider: tp,
          model: tm,
          error: 'test_model',
          provider_status: info.status,
          provider_kind: info.kind,
          provider_message: message,
        })
        .then(
          () => undefined,
          () => undefined,
        );
      return json(200, info);
    }
  }

  // 2. Validate input (size limits are part of the schema).
  const parsed = parseRequestSchema.safeParse(body);
  if (!parsed.success) return json(400, { error: 'invalid_request' });
  const request = parsed.data;
  if (request.image_base64 && request.image_base64.length * 0.75 > MAX_IMAGE_BYTES) {
    return json(413, { error: 'image_too_large' });
  }

  // 2b. Choose provider + model (only catalogued ones; anything else is refused).
  let provider: Provider = defaultProvider;
  let model = defaultModel;
  if (request.provider || request.model) {
    if (!request.provider || !request.model || !isAllowedModel(request.provider, request.model)) {
      return json(400, { error: 'invalid_model' });
    }
    provider = request.provider;
    model = request.model;
  }
  const llm = createProvider(provider, model, keys);
  if (!llm) return json(400, { error: 'provider_not_configured', provider });

  // 3. Rate limit (counters only).
  const { data: quota, error: quotaError } = await admin
    .rpc('consume_quota', {
      p_user: userId,
      p_daily_limit: DAILY_LIMIT,
      p_minute_limit: MINUTE_LIMIT,
    })
    .single<{ allowed: boolean; reason: string; daily_used: number }>();
  if (quotaError || !quota) return json(500, { error: 'quota_error' });
  if (!quota.allowed) {
    return json(429, {
      error: quota.reason,
      daily_limit: DAILY_LIMIT,
      daily_used: quota.daily_used,
    });
  }

  // 4. Call the model with one repair retry.
  let inputTokens = 0;
  let outputTokens = 0;
  let ok = false;
  const recordUsage = () =>
    admin
      .rpc('record_usage', {
        p_user: userId,
        p_provider: provider,
        p_model: model,
        p_in: inputTokens,
        p_out: outputTokens,
        // Only successful reads count as a read.
        p_reads: ok ? 1 : 0,
      })
      .then(
        () => undefined,
        () => undefined,
      );
  try {
    const result = await parseWithRepair(async (hint) => {
      const r = await llm.complete({
        system: SYSTEM_PROMPT,
        user: buildUserMessage(request, hint),
        imageBase64: request.image_base64,
        timeoutMs: MODEL_TIMEOUT_MS,
      });
      inputTokens += r.inputTokens;
      outputTokens += r.outputTokens;
      return r.output;
    });
    ok = true;
    await recordUsage();
    console.log(
      JSON.stringify({
        user: userId,
        provider,
        model,
        doc_type: result.doc_type,
        input_tokens: inputTokens,
        output_tokens: outputTokens,
        latency_ms: Date.now() - started,
      }),
    );
    return json(200, {
      ...result,
      usage: { daily_used: quota.daily_used, daily_limit: DAILY_LIMIT },
      meta: { provider, model, input_tokens: inputTokens, output_tokens: outputTokens },
    });
  } catch (e) {
    // A failed read must not use up the user's daily allowance.
    await admin.rpc('refund_quota', { p_user: userId }).then(
      () => undefined,
      () => undefined,
    );
    await recordUsage();

    const code = e instanceof InvalidModelOutputError ? 'invalid_model_output' : 'model_error';
    const pe = e instanceof ProviderError ? e : null;
    // Safe metadata only: never any document text.
    const message = pe
      ? pe.detail
      : e instanceof Error
        ? `${e.name}: ${e.message}`.slice(0, 200)
        : String(e).slice(0, 200);
    const info = {
      error: code,
      provider,
      model,
      status: pe?.status ?? null,
      kind: pe?.kind ?? (e instanceof Error ? e.name : null),
      message,
    };
    console.log(JSON.stringify({ user: userId, ...info, latency_ms: Date.now() - started }));
    await admin
      .from('ai_error_log')
      .insert({
        provider,
        model,
        error: code,
        provider_status: info.status,
        provider_kind: info.kind,
        provider_message: message,
      })
      .then(
        () => undefined,
        () => undefined,
      );
    return json(502, info);
  }
});
