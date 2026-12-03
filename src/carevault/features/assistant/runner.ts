import type {
  AssistantReply,
  AssistantRequest,
  ToolCall,
  WireMessage,
} from '@shared/assistant-protocol';
import { MAX_TOOL_ROUNDS, TOOL_STATUS, type ToolName } from '@shared/assistant-tools';

import { redactForAI, type RedactProfile } from '../ai/redact';
import { collectRefs, validateCitations, type Citation } from './citations';
import { runTool, type ToolContext } from './tools';

/** Sends one round to the assistant function; calls onDelta with streamed text. */
export type Transport = (
  req: AssistantRequest,
  onDelta: (text: string) => void,
) => Promise<AssistantReply>;

export interface ToolTrace {
  name: string;
  args: unknown;
  /** Unredacted result kept on the phone (for inline charts and history). */
  result: unknown;
  ok: boolean;
}

export interface QuestionOutcome {
  text: string;
  citations: Citation[];
  hadInvalid: boolean;
  tools: ToolTrace[];
  /** Full wire history including this question (for the next question). */
  history: WireMessage[];
  model: string | null;
  tokensIn: number;
  tokensOut: number;
  turnsLeft: number | null;
  rounds: number;
}

export interface RunOptions {
  question: string;
  history: WireMessage[];
  ctx: ToolContext;
  profile: RedactProfile;
  transport: Transport;
  today: string;
  context?: string | null;
  onStatus?: (status: string) => void;
  onDelta?: (text: string) => void;
}

/**
 * The client-side tool loop: the model asks for data, the phone runs the tool locally, redacts
 * the result and sends only that back. At most MAX_TOOL_ROUNDS rounds; then the server forces an answer.
 */
export async function runQuestion(o: RunOptions): Promise<QuestionOutcome> {
  const history: WireMessage[] = [...o.history, { role: 'user', text: o.question }];
  const tools: ToolTrace[] = [];
  let tokensIn = 0;
  let tokensOut = 0;
  let model: string | null = null;
  let turnsLeft: number | null = null;
  let round = 0;

  for (;;) {
    o.onStatus?.(round === 0 ? 'Thinking…' : 'Putting it together…');
    const reply = await o.transport(
      {
        messages: history,
        round,
        today: o.today,
        context: o.context ? redactForAI(o.context, o.profile) : null,
        stream: true,
        task: 'chat',
      },
      (t) => o.onDelta?.(t),
    );
    tokensIn += reply.tokens_in;
    tokensOut += reply.tokens_out;
    model = reply.model ?? model;
    if (reply.turns_left !== null) turnsLeft = reply.turns_left;

    const calls: ToolCall[] = round < MAX_TOOL_ROUNDS ? reply.tool_calls : [];
    history.push({
      role: 'assistant',
      text: reply.text,
      tool_calls: calls,
      provider_parts: reply.provider_parts,
    });
    if (calls.length === 0) {
      const known = collectRefs(tools.filter((t) => t.ok).map((t) => t.result));
      const cited = validateCitations(reply.text, known);
      return { ...cited, tools, history, model, tokensIn, tokensOut, turnsLeft, rounds: round + 1 };
    }

    for (const call of calls) {
      o.onStatus?.(TOOL_STATUS[call.name as ToolName] ?? 'Looking at your records…');
      const r = await runTool(o.ctx, call.name, call.args);
      tools.push({ name: call.name, args: call.args, result: r.data, ok: r.ok });
      // Only the redacted text of the result leaves the phone.
      history.push({
        role: 'tool',
        tool_call_id: call.id,
        name: call.name,
        result: redactForAI(JSON.stringify(r.data), o.profile),
      });
    }
    round++;
  }
}
