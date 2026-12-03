/**
 * Wire format between the app and the `assistant` Edge Function. Provider-neutral: the function
 * turns it into Gemini (or another provider) requests. Stateless: the app sends the history.
 */
import { z } from 'zod';

export const toolCallSchema = z.object({
  id: z.string().max(100),
  name: z.string().max(60),
  args: z.record(z.string(), z.unknown()).default({}),
});
export type ToolCall = z.infer<typeof toolCallSchema>;

export const wireMessageSchema = z.discriminatedUnion('role', [
  z.object({ role: z.literal('user'), text: z.string().max(4000) }),
  z.object({
    role: z.literal('assistant'),
    text: z.string().max(20_000).default(''),
    tool_calls: z.array(toolCallSchema).max(8).default([]),
    /** Opaque provider parts (e.g. Gemini thought signatures) echoed back unchanged. */
    provider_parts: z.array(z.unknown()).max(20).nullable().default(null),
  }),
  z.object({
    role: z.literal('tool'),
    tool_call_id: z.string().max(100),
    name: z.string().max(60),
    /** JSON text of the (redacted) tool result. */
    result: z.string().max(20_000),
  }),
]);
export type WireMessage = z.infer<typeof wireMessageSchema>;

export const assistantRequestSchema = z.object({
  messages: z.array(wireMessageSchema).min(1).max(40),
  /** 0 for the first call of a question; the quota is counted once per question. */
  round: z.number().int().min(0).max(10),
  today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  /** Optional context for "Explain this" (already redacted). */
  context: z.string().max(4000).nullable().default(null),
  stream: z.boolean().default(true),
  /** Small single-shot tasks without tools (summarise a note, suggest questions). */
  task: z.enum(['chat', 'summarise_note', 'extract_note', 'suggest_questions']).default('chat'),
});
export type AssistantRequest = z.infer<typeof assistantRequestSchema>;

/** Final (non-streamed) reply, also sent as the last SSE event ("done"). */
export const assistantReplySchema = z.object({
  text: z.string().default(''),
  tool_calls: z.array(toolCallSchema).default([]),
  provider_parts: z.array(z.unknown()).nullable().default(null),
  model: z.string().nullable().default(null),
  tokens_in: z.number().int().nonnegative().default(0),
  tokens_out: z.number().int().nonnegative().default(0),
  turns_left: z.number().int().nullable().default(null),
});
export type AssistantReply = z.infer<typeof assistantReplySchema>;

export const ASSISTANT_DAILY_TURNS = 30;
export const HISTORY_LIMIT = 10;
