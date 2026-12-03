import type { ParseRequest } from '@shared/schemas';

import { AiError, parseDocument } from '../apiClient';

const req: ParseRequest = {
  doc_type_hint: 'bill',
  ocr_text: 'x',
  image_base64: null,
  locale: 'en-IN',
  today: '2026-11-18',
  provider: null,
  model: null,
  known_hospitals: [],
  known_doctors: [],
};
const ok = {
  doc_type: 'bill',
  confidence: 0.9,
  data: { total_rupees: 100 },
  usage: { daily_used: 3 },
};
const res = (status: number, body: unknown) =>
  ({ status, ok: status < 300, json: async () => body }) as unknown as Response;
const deps = (f: jest.Mock) => ({
  fetchImpl: f as unknown as typeof fetch,
  getToken: async () => 'tok',
  baseUrl: 'https://x.supabase.co',
});

describe('parseDocument', () => {
  it('returns a validated result and usage', async () => {
    const f = jest.fn().mockResolvedValue(res(200, ok));
    const r = await parseDocument(req, deps(f));
    expect(r.result.doc_type).toBe('bill');
    expect(r.dailyUsed).toBe(3);
    expect(f.mock.calls[0][1].headers.authorization).toBe('Bearer tok');
  });

  it('retries once on a network error', async () => {
    const f = jest.fn().mockRejectedValueOnce(new Error('net')).mockResolvedValueOnce(res(200, ok));
    await parseDocument(req, deps(f));
    expect(f).toHaveBeenCalledTimes(2);
  });

  it('retries once on a 5xx and then gives up with a typed error', async () => {
    const f = jest.fn().mockResolvedValue(res(500, {}));
    await expect(parseDocument(req, deps(f))).rejects.toMatchObject({ code: 'server' });
    expect(f).toHaveBeenCalledTimes(2);
  });

  it.each([
    [429, { error: 'daily_limit' }, 'daily_limit'],
    [429, { error: 'minute_limit' }, 'minute_limit'],
    [401, {}, 'unauthorized'],
    [400, {}, 'bad_request'],
  ])('maps status %i to %s without retrying', async (status, body, code) => {
    const f = jest.fn().mockResolvedValue(res(status, body));
    await expect(parseDocument(req, deps(f))).rejects.toMatchObject({ code });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('rejects a response that does not match the schema', async () => {
    const f = jest.fn().mockResolvedValue(res(200, { doc_type: 'bill', confidence: 9 }));
    await expect(parseDocument(req, deps(f))).rejects.toMatchObject({ code: 'invalid_response' });
  });

  it('reports a server without that provider as provider_unavailable (no retry)', async () => {
    const f = jest.fn().mockResolvedValue(res(400, { error: 'provider_not_configured' }));
    await expect(parseDocument(req, deps(f))).rejects.toMatchObject({
      code: 'provider_unavailable',
    });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('returns the provider and model that answered', async () => {
    const f = jest.fn().mockResolvedValue(
      res(200, {
        ...ok,
        meta: {
          provider: 'gemini',
          model: 'gemini-2.5-flash',
          input_tokens: 100,
          output_tokens: 20,
        },
      }),
    );
    const r = await parseDocument(req, deps(f));
    expect(r.meta).toEqual({
      provider: 'gemini',
      model: 'gemini-2.5-flash',
      inputTokens: 100,
      outputTokens: 20,
    });
  });

  it('reports not_configured with no base url', async () => {
    const e = await parseDocument(req, { getToken: async () => 't', baseUrl: '' }).catch((x) => x);
    expect(e).toBeInstanceOf(AiError);
    expect(e.code).toBe('not_configured');
  });
});
