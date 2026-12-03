import { z } from 'zod';

import { PROVIDERS, type Provider } from './shared/models.ts';
import {
  buildAnthropicBody,
  buildAnthropicPing,
  buildGeminiPing,
  buildGeminiBody,
  extractAnthropic,
  extractGemini,
  systemPromptForJson,
  type CompletionOutput,
} from './shared/providers.ts';
import {
  billResultSchema,
  labReportResultSchema,
  opTicketResultSchema,
  prescriptionResultSchema,
  PARSED_DOC_TYPES,
} from './shared/schemas.ts';

/** A model provider: takes the prompt, returns the raw (unvalidated) arguments. */
export interface LlmProvider {
  readonly provider: Provider;
  readonly model: string;
  complete(input: {
    system: string;
    user: string;
    imageBase64: string | null;
    timeoutMs: number;
  }): Promise<CompletionOutput>;
  /** Tiny request to check the key and the model name work. Throws ProviderError if refused. */
  ping(timeoutMs: number): Promise<void>;
}

const schemaFor = (s: z.ZodType) => z.toJSONSchema(s, { io: 'input', unrepresentable: 'any' });

const stripMeta = (schema: unknown): unknown => {
  if (Array.isArray(schema)) return schema.map(stripMeta);
  if (schema && typeof schema === 'object') {
    return Object.fromEntries(
      Object.entries(schema as Record<string, unknown>)
        .filter(([k]) => k !== '$schema')
        .map(([k, v]) => [k, stripMeta(v)]),
    );
  }
  return schema;
};

/** JSON schema of the result (root must be an object). */
export function resultToolSchema(): Record<string, unknown> {
  return stripMeta({
    type: 'object',
    properties: {
      doc_type: { type: 'string', enum: [...PARSED_DOC_TYPES] },
      confidence: { type: 'number', minimum: 0, maximum: 1 },
      data: {
        anyOf: [
          schemaFor(opTicketResultSchema),
          schemaFor(prescriptionResultSchema),
          schemaFor(labReportResultSchema),
          schemaFor(billResultSchema),
          { type: 'object' },
        ],
      },
      warnings: { type: 'array', items: { type: 'string' } },
    },
    required: ['doc_type', 'confidence', 'data'],
  }) as Record<string, unknown>;
}

/** Thrown when the model provider answers with an error. Carries only safe metadata. */
export class ProviderError extends Error {
  constructor(
    public readonly status: number,
    /** Provider error type/status, e.g. "invalid_request_error" or "NOT_FOUND". */
    public readonly kind: string,
    /** The provider's own short message (it does not contain our request). */
    public readonly detail: string,
  ) {
    super(`llm_http_${status}`);
  }
}

async function post(
  url: string,
  headers: Record<string, string>,
  body: unknown,
  timeoutMs: number,
) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    let kind = '';
    let detail = '';
    try {
      const j = (await res.json()) as {
        error?: { type?: string; status?: string; code?: string | number; message?: string };
      };
      kind = String(j.error?.type ?? j.error?.status ?? j.error?.code ?? '');
      detail = String(j.error?.message ?? '').slice(0, 200);
    } catch {
      // the body was not JSON
    }
    throw new ProviderError(res.status, kind, detail);
  }
  return res.json();
}

/**
 * Model ids the provider currently offers to this key (null when the list cannot be read).
 * Lets the app mark catalogued models that were renamed or retired, instead of failing later.
 */
export async function listProviderModels(
  provider: Provider,
  apiKey: string | undefined,
): Promise<string[] | null> {
  if (!apiKey) return null;
  try {
    if (provider === 'gemini') {
      const res = await fetch(
        'https://generativelanguage.googleapis.com/v1beta/models?pageSize=200',
        {
          headers: { 'x-goog-api-key': apiKey },
          signal: AbortSignal.timeout(8_000),
        },
      );
      if (!res.ok) return null;
      const j = (await res.json()) as {
        models?: { name?: string; supportedGenerationMethods?: string[] }[];
      };
      return (j.models ?? [])
        .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
        .map((m) => String(m.name ?? '').replace(/^models\//, ''))
        .filter(Boolean);
    }
    const res = await fetch('https://api.anthropic.com/v1/models?limit=100', {
      headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return null;
    const j = (await res.json()) as { data?: { id?: string }[] };
    return (j.data ?? []).map((m) => String(m.id ?? '')).filter(Boolean);
  } catch {
    return null;
  }
}

export function anthropicProvider(apiKey: string, model: string): LlmProvider {
  return {
    provider: 'anthropic',
    model,
    async complete({ system, user, imageBase64, timeoutMs }) {
      const json = await post(
        'https://api.anthropic.com/v1/messages',
        { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
        buildAnthropicBody(model, { system, user, imageBase64 }, resultToolSchema()),
        timeoutMs,
      );
      return extractAnthropic(json);
    },
    async ping(timeoutMs) {
      await post(
        'https://api.anthropic.com/v1/messages',
        { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
        buildAnthropicPing(model),
        timeoutMs,
      );
    },
  };
}

export function geminiProvider(apiKey: string, model: string): LlmProvider {
  return {
    provider: 'gemini',
    model,
    async complete({ system, user, imageBase64, timeoutMs }) {
      const json = await post(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        { 'x-goog-api-key': apiKey },
        buildGeminiBody(
          { system: systemPromptForJson(system), user, imageBase64 },
          JSON.stringify(resultToolSchema()),
        ),
        timeoutMs,
      );
      return extractGemini(json);
    },
    async ping(timeoutMs) {
      await post(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        { 'x-goog-api-key': apiKey },
        buildGeminiPing(),
        timeoutMs,
      );
    },
  };
}

export interface ProviderKeys {
  anthropic: string | undefined;
  gemini: string | undefined;
}

/** Which providers have a key configured on the server. */
export function availableProviders(keys: ProviderKeys): Record<Provider, boolean> {
  return Object.fromEntries(PROVIDERS.map((p) => [p, !!keys[p]])) as Record<Provider, boolean>;
}

export function createProvider(
  provider: Provider,
  model: string,
  keys: ProviderKeys,
): LlmProvider | null {
  const key = keys[provider];
  if (!key) return null;
  return provider === 'gemini' ? geminiProvider(key, model) : anthropicProvider(key, model);
}
