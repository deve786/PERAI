/** Pure helpers to talk to Gemini's generateContent API with function calling (tested). */
import type { ToolDefinition } from './assistant-tools.ts';
import type { ToolCall, WireMessage } from './assistant-protocol.ts';

type Json = Record<string, unknown>;

const KEEP = new Set([
  'type',
  'description',
  'properties',
  'required',
  'items',
  'enum',
  'nullable',
  'minimum',
  'maximum',
  'format',
]);

/** JSON Schema (from zod) → the OpenAPI subset Gemini function declarations accept. */
export function toGeminiSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(toGeminiSchema);
  if (!schema || typeof schema !== 'object') return schema;
  const s = schema as Json;
  // zod .nullish() → anyOf: [X, {type: 'null'}]  ⇒  X + nullable
  const variants = (s.anyOf ?? s.oneOf) as Json[] | undefined;
  if (Array.isArray(variants)) {
    const nonNull = variants.filter((v) => v.type !== 'null');
    if (nonNull.length === 1)
      return {
        ...(toGeminiSchema(nonNull[0]) as Json),
        nullable: true,
        ...(s.description ? { description: s.description } : {}),
      };
    return toGeminiSchema(nonNull[0] ?? { type: 'string' });
  }
  const out: Json = {};
  for (const [k, v] of Object.entries(s)) {
    if (!KEEP.has(k)) continue;
    if (k === 'properties' && v && typeof v === 'object') {
      out.properties = Object.fromEntries(
        Object.entries(v as Json).map(([pk, pv]) => [pk, toGeminiSchema(pv)]),
      );
    } else if (k === 'items') {
      out.items = toGeminiSchema(v);
    } else if (k === 'format' && !['date-time', 'enum'].includes(String(v))) {
      continue;
    } else {
      out[k] = v;
    }
  }
  if (out.type === 'object' && !out.properties) out.properties = {};
  return out;
}

export function geminiTools(defs: ToolDefinition[]) {
  return [
    {
      functionDeclarations: defs.map((d) => ({
        name: d.name,
        description: d.description,
        parameters: toGeminiSchema(d.parameters),
      })),
    },
  ];
}

/** Wire history → Gemini contents. Assistant turns reuse provider parts (thought signatures). */
export function toGeminiContents(messages: WireMessage[], context: string | null): Json[] {
  const contents: Json[] = [];
  let pendingResponses: Json[] = [];
  const flush = () => {
    if (pendingResponses.length) {
      contents.push({ role: 'user', parts: pendingResponses });
      pendingResponses = [];
    }
  };
  messages.forEach((m, i) => {
    if (m.role === 'tool') {
      let response: unknown;
      try {
        response = JSON.parse(m.result);
      } catch {
        response = { text: m.result };
      }
      pendingResponses.push({ functionResponse: { name: m.name, response: { result: response } } });
      return;
    }
    flush();
    if (m.role === 'user') {
      const isLastUser = messages.slice(i + 1).every((x) => x.role !== 'user');
      const text =
        context && isLastUser
          ? `${m.text}\n\nContext from the record the person is looking at:\n${context}`
          : m.text;
      contents.push({ role: 'user', parts: [{ text }] });
    } else if (m.provider_parts && m.provider_parts.length) {
      contents.push({ role: 'model', parts: m.provider_parts });
    } else {
      const parts: Json[] = [];
      if (m.text) parts.push({ text: m.text });
      for (const c of m.tool_calls) parts.push({ functionCall: { name: c.name, args: c.args } });
      if (parts.length) contents.push({ role: 'model', parts });
    }
  });
  flush();
  return contents;
}

export interface GeminiTurn {
  text: string;
  toolCalls: ToolCall[];
  /** All model parts, to echo back next round. */
  parts: unknown[];
  tokensIn: number;
  tokensOut: number;
}

/** Folds one (streamed or whole) generateContent JSON chunk into the running turn. */
export function addGeminiChunk(turn: GeminiTurn, chunk: unknown): { textDelta: string } {
  const c = chunk as {
    candidates?: { content?: { parts?: Json[] } }[];
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
  };
  let textDelta = '';
  for (const p of c.candidates?.[0]?.content?.parts ?? []) {
    turn.parts.push(p);
    if (typeof p.text === 'string' && !p.thought) {
      textDelta += p.text;
    }
    const fc = p.functionCall as { name?: string; args?: Json; id?: string } | undefined;
    if (fc?.name) {
      turn.toolCalls.push({
        id: fc.id ?? `call_${turn.toolCalls.length + 1}`,
        name: fc.name,
        args: fc.args ?? {},
      });
    }
  }
  turn.text += textDelta;
  if (c.usageMetadata) {
    turn.tokensIn = c.usageMetadata.promptTokenCount ?? turn.tokensIn;
    turn.tokensOut = c.usageMetadata.candidatesTokenCount ?? turn.tokensOut;
  }
  return { textDelta };
}

export const emptyTurn = (): GeminiTurn => ({
  text: '',
  toolCalls: [],
  parts: [],
  tokensIn: 0,
  tokensOut: 0,
});

/** Splits an SSE byte stream buffer into complete "data:" payloads; returns the leftover. */
export function splitSse(buffer: string): { events: string[]; rest: string } {
  const blocks = buffer.split(/\r?\n\r?\n/);
  const rest = blocks.pop() ?? '';
  const events = blocks
    .map((b) =>
      b
        .split(/\r?\n/)
        .filter((l) => l.startsWith('data:'))
        .map((l) => l.slice(5).trimStart())
        .join('\n'),
    )
    .filter(Boolean);
  return { events, rest };
}
