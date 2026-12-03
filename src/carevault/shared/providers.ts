/**
 * Pure request/response helpers for each model provider (no network), so they can be unit-tested
 * and reused by the Edge Function.
 */
export interface CompletionInput {
  system: string;
  user: string;
  imageBase64: string | null;
}

export interface CompletionOutput {
  output: unknown;
  inputTokens: number;
  outputTokens: number;
}

// ------------------------------------------------------------------ Anthropic
export function buildAnthropicBody(
  model: string,
  input: CompletionInput,
  toolSchema: Record<string, unknown>,
) {
  const content: unknown[] = [];
  if (input.imageBase64) {
    content.push({
      type: 'image',
      source: { type: 'base64', media_type: 'image/jpeg', data: input.imageBase64 },
    });
  }
  content.push({ type: 'text', text: input.user });
  return {
    model,
    max_tokens: 4096,
    system: input.system,
    tools: [
      {
        name: 'return_result',
        description: 'Return the structured data extracted from the document.',
        input_schema: toolSchema,
      },
    ],
    tool_choice: { type: 'tool', name: 'return_result' },
    messages: [{ role: 'user', content }],
  };
}

export function extractAnthropic(json: unknown): CompletionOutput {
  const j = json as {
    content?: { type: string; input?: unknown }[];
    usage?: { input_tokens?: number; output_tokens?: number };
  };
  const tool = j.content?.find((c) => c.type === 'tool_use');
  return {
    output: tool?.input ?? null,
    inputTokens: j.usage?.input_tokens ?? 0,
    outputTokens: j.usage?.output_tokens ?? 0,
  };
}

// --------------------------------------------------------------------- Gemini
/** Gemini has no tool-call here: it is asked for a JSON object, which zod then validates. */
export function buildGeminiBody(input: CompletionInput, schemaHint: string) {
  const parts: unknown[] = [];
  if (input.imageBase64)
    parts.push({ inlineData: { mimeType: 'image/jpeg', data: input.imageBase64 } });
  parts.push({
    text: `${input.user}\n\nReturn ONLY one JSON object with this shape (JSON Schema):\n${schemaHint}`,
  });
  return {
    systemInstruction: { parts: [{ text: input.system }] },
    contents: [{ role: 'user', parts }],
    generationConfig: {
      responseMimeType: 'application/json',
      temperature: 0,
      maxOutputTokens: 8192,
    },
  };
}

export function extractGemini(json: unknown): CompletionOutput {
  const j = json as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
  };
  const text = j.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
  let output: unknown = null;
  try {
    // Models sometimes wrap JSON in a code fence even when asked not to.
    output = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, '').trim());
  } catch {
    output = null;
  }
  return {
    output,
    inputTokens: j.usageMetadata?.promptTokenCount ?? 0,
    outputTokens: j.usageMetadata?.candidatesTokenCount ?? 0,
  };
}

/** The Anthropic prompt tells the model to call a tool; other providers get plain-JSON wording. */
export function systemPromptForJson(system: string): string {
  return system.replace(
    'Call the return_result tool with data that matches its schema. Nothing else.',
    'Reply with a single JSON object that matches the given schema. No other text.',
  );
}

// ----------------------------------------------------------------- model check
/** Smallest possible request, used by the "Test model" button. Carries no user data. */
export function buildAnthropicPing(model: string) {
  return { model, max_tokens: 8, messages: [{ role: 'user', content: 'Reply with the word OK.' }] };
}

export function buildGeminiPing() {
  return {
    contents: [{ role: 'user', parts: [{ text: 'Reply with the word OK.' }] }],
    generationConfig: { maxOutputTokens: 64, temperature: 0 },
  };
}
