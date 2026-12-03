import { parseResponseSchema, type ParseRequest, type ParseResponse } from '@shared/schemas';

import { SUPABASE_URL } from './config';

export type AiErrorCode =
  | 'not_configured'
  | 'offline'
  | 'timeout'
  | 'unauthorized'
  | 'minute_limit'
  | 'daily_limit'
  | 'provider_unavailable'
  | 'bad_request'
  | 'server'
  | 'invalid_response';

export class AiError extends Error {
  constructor(
    public readonly code: AiErrorCode,
    /** Retrying later may help (network, timeout, server, rate limit). */
    public readonly retryable: boolean,
    /** Safe detail from the server, e.g. "gemini gemini-3.8-flash 429 RESOURCE_EXHAUSTED". */
    public readonly detail: string | null = null,
  ) {
    super(code);
  }
}

export interface ParseResult {
  result: ParseResponse;
  dailyUsed: number | null;
  /** Which provider/model actually answered, and tokens used. */
  meta: { provider: string; model: string; inputTokens: number; outputTokens: number } | null;
}

interface Deps {
  fetchImpl?: typeof fetch;
  getToken: () => Promise<string | null>;
  baseUrl?: string;
  timeoutMs?: number;
}

const TIMEOUT_MS = 20_000;

async function attempt(req: ParseRequest, d: Deps): Promise<ParseResult> {
  const base = d.baseUrl ?? SUPABASE_URL;
  if (!base) throw new AiError('not_configured', false);
  const token = await d.getToken();
  if (!token) throw new AiError('unauthorized', true);

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), d.timeoutMs ?? TIMEOUT_MS);
  let res: Response;
  try {
    res = await (d.fetchImpl ?? fetch)(`${base}/functions/v1/parse-document`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify(req),
      signal: ctrl.signal,
    });
  } catch {
    throw new AiError(ctrl.signal.aborted ? 'timeout' : 'offline', true);
  } finally {
    clearTimeout(timer);
  }

  if (res.status === 401) throw new AiError('unauthorized', true);
  if (res.status === 429) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new AiError(body.error === 'daily_limit' ? 'daily_limit' : 'minute_limit', true);
  }
  if (res.status >= 400 && res.status < 500) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    if (body.error === 'provider_not_configured' || body.error === 'invalid_model') {
      throw new AiError('provider_unavailable', false);
    }
    throw new AiError('bad_request', false);
  }
  if (!res.ok) {
    const b = (await res.json().catch(() => ({}))) as {
      error?: string;
      provider?: string;
      model?: string;
      status?: number;
      kind?: string;
      message?: string;
    };
    const detail = [b.provider, b.model, b.status, b.kind, b.message].filter(Boolean).join(' ');
    throw new AiError('server', true, detail || b.error || `http ${res.status}`);
  }

  interface Body {
    usage?: { daily_used?: number };
    meta?: { provider?: string; model?: string; input_tokens?: number; output_tokens?: number };
  }
  const json = (await res.json().catch(() => null)) as Body | null;
  const parsed = parseResponseSchema.safeParse(json);
  if (!parsed.success) throw new AiError('invalid_response', true);
  const m = json?.meta;
  return {
    result: parsed.data,
    dailyUsed: json?.usage?.daily_used ?? null,
    meta:
      m?.provider && m.model
        ? {
            provider: m.provider,
            model: m.model,
            inputTokens: m.input_tokens ?? 0,
            outputTokens: m.output_tokens ?? 0,
          }
        : null,
  };
}

/** Sends one document to the backend: 20 s timeout, one retry on network/server errors. */
export async function parseDocument(req: ParseRequest, deps: Deps): Promise<ParseResult> {
  try {
    return await attempt(req, deps);
  } catch (e) {
    const retryable = e instanceof AiError && ['offline', 'timeout', 'server'].includes(e.code);
    if (!retryable) throw e;
    return attempt(req, deps);
  }
}

export interface ServerModels {
  providers: Record<string, boolean>;
  /** Model ids each provider currently offers (null = could not be read). */
  offered?: Record<string, string[] | null>;
  default: { provider: string; model: string };
}

export interface ModelTestResult {
  ok: boolean;
  latencyMs: number | null;
  /** Safe reason text, e.g. "gemini gemini-2.5-pro 404 NOT_FOUND models/x is not found". */
  detail: string | null;
  /** True when the phone could not reach the server at all. */
  unreachable: boolean;
}

/** Asks the server to make a tiny call to the chosen model. Sends no user data and uses no read. */
export async function testModel(
  provider: string,
  model: string,
  deps: Deps,
): Promise<ModelTestResult> {
  const base = deps.baseUrl ?? SUPABASE_URL;
  const token = await deps.getToken();
  if (!base || !token)
    return { ok: false, latencyMs: null, detail: 'not set up in this build', unreachable: true };
  try {
    const res = await (deps.fetchImpl ?? fetch)(`${base}/functions/v1/parse-document`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ test_model: true, provider, model }),
    });
    const b = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      latency_ms?: number;
      provider?: string;
      model?: string;
      status?: number;
      kind?: string;
      message?: string;
      error?: string;
    };
    if (res.ok && b.ok)
      return { ok: true, latencyMs: b.latency_ms ?? null, detail: null, unreachable: false };
    const detail =
      [b.provider, b.model, b.status, b.kind, b.message].filter(Boolean).join(' ') ||
      b.error ||
      `http ${res.status}`;
    return { ok: false, latencyMs: null, detail, unreachable: false };
  } catch {
    return { ok: false, latencyMs: null, detail: 'offline', unreachable: true };
  }
}

/** Which providers the server has keys for (uses no reads). Null when offline or not set up. */
export async function fetchServerModels(deps: Deps): Promise<ServerModels | null> {
  const base = deps.baseUrl ?? SUPABASE_URL;
  const token = await deps.getToken();
  if (!base || !token) return null;
  try {
    const res = await (deps.fetchImpl ?? fetch)(`${base}/functions/v1/parse-document`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ list_models: true }),
    });
    if (!res.ok) return null;
    return (await res.json()) as ServerModels;
  } catch {
    return null;
  }
}
