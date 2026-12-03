// Supabase Edge Function: transcribe a voice note.
// The audio lives in memory for this request only: it is never written to storage or logs, and it
// is dropped as soon as the transcript comes back. Only metadata is logged.
import { createClient } from 'jsr:@supabase/supabase-js@2';

import {
  DAILY_TRANSCRIBE_SECONDS,
  transcribePrompt,
  transcribeRequestSchema,
} from './shared/transcribe-protocol.ts';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** Speech-to-text provider interface (Gemini today; swap via STT_PROVIDER). */
interface SttProvider {
  transcribe(
    audioBase64: string,
    mime: string,
    language: string,
  ): Promise<{ text: string; tokensIn: number; tokensOut: number }>;
}

function geminiStt(apiKey: string, model: string): SttProvider {
  return {
    async transcribe(audio, mime, language) {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
          body: JSON.stringify({
            contents: [
              {
                role: 'user',
                parts: [
                  { inlineData: { mimeType: mime, data: audio } },
                  { text: transcribePrompt(language) },
                ],
              },
            ],
            generationConfig: { temperature: 0, maxOutputTokens: 8192 },
          }),
          signal: AbortSignal.timeout(90_000),
        },
      );
      if (!res.ok) {
        let detail = '';
        try {
          const j = (await res.json()) as { error?: { status?: string; message?: string } };
          detail =
            `${j.error?.status ?? ''} ${String(j.error?.message ?? '').slice(0, 160)}`.trim();
        } catch {
          // not JSON
        }
        throw new Error(`stt_http_${res.status} ${detail}`);
      }
      const j = (await res.json()) as {
        candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[];
        usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
      };
      const text = (j.candidates?.[0]?.content?.parts ?? [])
        .filter((p) => !p.thought)
        .map((p) => p.text ?? '')
        .join('')
        .trim();
      return {
        text,
        tokensIn: j.usageMetadata?.promptTokenCount ?? 0,
        tokensOut: j.usageMetadata?.candidatesTokenCount ?? 0,
      };
    },
  };
}

Deno.serve(async (req) => {
  const started = Date.now();
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });
  const url = Deno.env.get('SUPABASE_URL')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const provider = Deno.env.get('STT_PROVIDER') ?? 'gemini';
  const apiKey = Deno.env.get('STT_API_KEY') ?? Deno.env.get('GEMINI_API_KEY');
  const model = Deno.env.get('STT_MODEL') ?? 'gemini-3.8-flash';
  const limit = Number(Deno.env.get('TRANSCRIBE_DAILY_SECONDS') ?? DAILY_TRANSCRIBE_SECONDS);

  const userClient = createClient(url, anonKey, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  const { data: userData } = await userClient.auth.getUser();
  const userId = userData.user?.id;
  if (!userId) return json(401, { error: 'unauthorized' });
  if (provider !== 'gemini' || !apiKey) return json(400, { error: 'provider_not_configured' });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json(400, { error: 'invalid_json' });
  }
  const parsed = transcribeRequestSchema.safeParse(body);
  if (!parsed.success) return json(400, { error: 'invalid_request' });
  const r = parsed.data;

  const admin = createClient(url, serviceKey);
  const { data: q, error } = await admin
    .rpc('consume_transcribe_seconds', {
      p_user: userId,
      p_seconds: r.duration_sec,
      p_limit: limit,
    })
    .single<{ allowed: boolean; used: number }>();
  if (error || !q) return json(500, { error: 'quota_error' });
  if (!q.allowed)
    return json(429, { error: 'daily_limit', used_seconds: q.used, limit_seconds: limit });

  try {
    const out = await geminiStt(apiKey, model).transcribe(r.audio_base64, r.mime_type, r.language);
    console.log(
      JSON.stringify({
        user: userId,
        fn: 'transcribe',
        model,
        seconds: r.duration_sec,
        tokens_in: out.tokensIn,
        tokens_out: out.tokensOut,
        latency_ms: Date.now() - started,
      }),
    );
    return json(200, {
      transcript: out.text,
      language: r.language,
      seconds_left: Math.max(0, limit - q.used),
    });
  } catch (e) {
    await admin
      .rpc('refund_transcribe_seconds', { p_user: userId, p_seconds: r.duration_sec })
      .then(
        () => undefined,
        () => undefined,
      );
    const message = e instanceof Error ? e.message.slice(0, 200) : 'stt_error';
    console.log(
      JSON.stringify({
        user: userId,
        fn: 'transcribe',
        model,
        error: message,
        latency_ms: Date.now() - started,
      }),
    );
    await admin
      .from('ai_error_log')
      .insert({ provider: 'gemini', model, error: 'transcribe', provider_message: message })
      .then(
        () => undefined,
        () => undefined,
      );
    return json(502, { error: 'stt_error', message });
  }
});
