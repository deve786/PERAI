import { DEFAULT_MODEL, findModel, isAllowedModel, MODEL_CATALOG } from '../models';
import {
  buildAnthropicBody,
  buildAnthropicPing,
  buildGeminiPing,
  buildGeminiBody,
  extractAnthropic,
  extractGemini,
  systemPromptForJson,
} from '../providers';
import { SYSTEM_PROMPT } from '../prompt';

describe('model catalog', () => {
  it('only allows listed provider + model pairs', () => {
    expect(isAllowedModel('gemini', 'gemini-3.8-flash')).toBe(true);
    expect(isAllowedModel('gemini', 'gemini-3.5-flash-lite')).toBe(true);
    expect(isAllowedModel('anthropic', 'claude-haiku-5-5')).toBe(false); // Claude removed
    expect(isAllowedModel('gemini', 'gemini-2.5-flash')).toBe(false); // retired by Google
    expect(isAllowedModel('openai', 'gpt-x')).toBe(false);
    expect(isAllowedModel('anthropic', '../../evil')).toBe(false);
  });
  it('has a default and unique ids per provider', () => {
    expect(findModel(DEFAULT_MODEL.provider, DEFAULT_MODEL.id)).toBeTruthy();
    const keys = MODEL_CATALOG.map((m) => `${m.provider}:${m.id}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('anthropic helpers', () => {
  it('forces the tool call and adds the image when given', () => {
    const b = buildAnthropicBody(
      'm',
      { system: 's', user: 'u', imageBase64: 'abc' },
      { type: 'object' },
    );
    expect(b.tool_choice).toEqual({ type: 'tool', name: 'return_result' });
    expect(JSON.stringify(b.messages)).toContain('"type":"image"');
    expect(
      JSON.stringify(
        buildAnthropicBody('m', { system: 's', user: 'u', imageBase64: null }, {}).messages,
      ),
    ).not.toContain('image');
  });
  it('reads the tool input and token counts', () => {
    const r = extractAnthropic({
      content: [{ type: 'text' }, { type: 'tool_use', input: { a: 1 } }],
      usage: { input_tokens: 10, output_tokens: 5 },
    });
    expect(r).toEqual({ output: { a: 1 }, inputTokens: 10, outputTokens: 5 });
    expect(extractAnthropic({}).output).toBeNull();
  });
});

describe('gemini helpers', () => {
  it('asks for JSON, with the schema in the prompt', () => {
    const b = buildGeminiBody({ system: 's', user: 'u', imageBase64: 'abc' }, '{"type":"object"}');
    expect(b.generationConfig.responseMimeType).toBe('application/json');
    expect(JSON.stringify(b.contents)).toContain('inlineData');
    expect(JSON.stringify(b.contents)).toContain('{\\"type\\":\\"object\\"}');
  });
  it('parses JSON, including inside a code fence, and reads usage', () => {
    const wrap = (t: string) => ({
      candidates: [{ content: { parts: [{ text: t }] } }],
      usageMetadata: { promptTokenCount: 7, candidatesTokenCount: 3 },
    });
    expect(extractGemini(wrap('{"x":1}'))).toEqual({
      output: { x: 1 },
      inputTokens: 7,
      outputTokens: 3,
    });
    expect(extractGemini(wrap('```json\n{"x":2}\n```')).output).toEqual({ x: 2 });
    expect(extractGemini(wrap('not json')).output).toBeNull();
    expect(extractGemini({}).output).toBeNull();
  });
  it('rewrites the tool wording for plain-JSON providers', () => {
    expect(systemPromptForJson(SYSTEM_PROMPT)).not.toContain('return_result');
    expect(systemPromptForJson(SYSTEM_PROMPT)).toContain('single JSON object');
  });
});

describe('model check requests', () => {
  it('are tiny and carry no user data', () => {
    const a = buildAnthropicPing('m');
    expect(a.max_tokens).toBeLessThanOrEqual(16);
    expect(JSON.stringify(a)).not.toMatch(/ocr|patient/i);
    expect(JSON.stringify(buildGeminiPing())).toContain('Reply with the word OK');
  });
});

describe('normalizeChoice', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { normalizeChoice } = require('../models') as typeof import('../models');
  const fallback = { provider: 'gemini', model: 'gemini-3.8-flash' };
  it('keeps a valid saved choice', () => {
    expect(normalizeChoice('gemini', 'gemini-3.5-flash-lite')).toEqual({
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
    });
  });
  it('falls back to Gemini 3.8 Flash for retired or removed models', () => {
    expect(normalizeChoice('gemini', 'gemini-2.5-pro')).toEqual(fallback);
    expect(normalizeChoice('gemini', 'gemini-2.5-flash')).toEqual(fallback);
    expect(normalizeChoice('anthropic', 'claude-haiku-5-5')).toEqual(fallback);
    expect(normalizeChoice('openai', 'x')).toEqual(fallback);
  });
});
