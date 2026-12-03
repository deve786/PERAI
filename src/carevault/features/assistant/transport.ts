import {
  assistantReplySchema,
  type AssistantReply,
  type AssistantRequest,
} from '@shared/assistant-protocol';
import { splitSse } from '@shared/assistant-gemini';
import { fetch as expoFetch } from 'expo/fetch';

import { SUPABASE_URL } from '../ai/config';
import { getAccessToken } from '../ai/session';

export class AssistantError extends Error {
  constructor(
    public readonly code: 'offline' | 'unauthorized' | 'daily_limit' | 'not_configured' | 'server',
    public readonly detail: string | null = null,
  ) {
    super(code);
  }
}

const url = () => `${SUPABASE_URL}/functions/v1/assistant`;

async function headers(): Promise<Record<string, string>> {
  const token = await getAccessToken();
  if (!SUPABASE_URL) throw new AssistantError('not_configured');
  if (!token) throw new AssistantError('unauthorized');
  return { 'content-type': 'application/json', authorization: `Bearer ${token}` };
}

async function errorFrom(res: {
  status: number;
  json: () => Promise<unknown>;
}): Promise<AssistantError> {
  const b = (await res.json().catch(() => ({}))) as {
    error?: string;
    status?: number;
    kind?: string;
    message?: string;
  };
  if (res.status === 429) return new AssistantError('daily_limit');
  if (res.status === 401) return new AssistantError('unauthorized');
  if (b.error === 'provider_not_configured') return new AssistantError('not_configured');
  return new AssistantError(
    'server',
    [b.status, b.kind, b.message].filter(Boolean).join(' ') || b.error || `http ${res.status}`,
  );
}

/** Non-streaming request (fallback, and single-shot tasks). */
export async function sendOnce(req: AssistantRequest): Promise<AssistantReply> {
  let res: Response;
  try {
    res = await fetch(url(), {
      method: 'POST',
      headers: await headers(),
      body: JSON.stringify({ ...req, stream: false }),
    });
  } catch (e) {
    if (e instanceof AssistantError) throw e;
    throw new AssistantError('offline');
  }
  if (!res.ok) throw await errorFrom(res);
  return assistantReplySchema.parse(await res.json());
}

/** Streams the answer word by word (SSE); falls back to a single request if streaming fails. */
export async function sendStreaming(
  req: AssistantRequest,
  onDelta: (t: string) => void,
): Promise<AssistantReply> {
  let res: Awaited<ReturnType<typeof expoFetch>>;
  try {
    res = await expoFetch(url(), {
      method: 'POST',
      headers: await headers(),
      body: JSON.stringify({ ...req, stream: true }),
    });
  } catch (e) {
    if (e instanceof AssistantError) throw e;
    return sendOnce(req);
  }
  if (!res.ok) throw await errorFrom(res);
  const reader = res.body?.getReader();
  if (!reader) return sendOnce(req);
  const dec = new TextDecoder();
  let buf = '';
  let final: AssistantReply | null = null;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    // Our events carry "event:" lines; splitSse only keeps the data payloads, so re-split here.
    const blocks = buf.split(/\r?\n\r?\n/);
    buf = blocks.pop() ?? '';
    for (const block of blocks) {
      const ev = /^event:\s*(\w+)/m.exec(block)?.[1] ?? 'message';
      const data = splitSse(`${block}\n\n`).events[0];
      if (!data) continue;
      const payload = JSON.parse(data) as Record<string, unknown>;
      if (ev === 'delta' && typeof payload.text === 'string') onDelta(payload.text);
      else if (ev === 'done') final = assistantReplySchema.parse(payload);
      else if (ev === 'error')
        throw new AssistantError(
          'server',
          [payload.status, payload.kind, payload.message].filter(Boolean).join(' ') ||
            'model_error',
        );
    }
  }
  if (!final) throw new AssistantError('server', 'stream ended early');
  return final;
}

/** Questions used today (for "18 questions left today"). */
export async function fetchAssistantUsage(): Promise<{ used: number; limit: number } | null> {
  try {
    const res = await fetch(url(), {
      method: 'POST',
      headers: await headers(),
      body: JSON.stringify({ usage: true }),
    });
    if (!res.ok) return null;
    return (await res.json()) as { used: number; limit: number };
  } catch {
    return null;
  }
}
