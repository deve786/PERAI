import {
  addGeminiChunk,
  emptyTurn,
  geminiTools,
  splitSse,
  toGeminiContents,
  toGeminiSchema,
} from '../assistant-gemini';
import { assistantRequestSchema } from '../assistant-protocol';
import { assistantSystemPrompt } from '../assistant-prompt';
import { REF_RE, TOOL_NAMES, toolDefinitions } from '../assistant-tools';

describe('tool definitions for Gemini', () => {
  it('defines all 11 tools with plain OpenAPI-style schemas', () => {
    const defs = toolDefinitions();
    expect(defs.map((d) => d.name)).toEqual(TOOL_NAMES);
    expect(TOOL_NAMES).toHaveLength(11);
    const g = JSON.stringify(geminiTools(defs));
    expect(g).not.toMatch(/anyOf|oneOf|\$schema|additionalProperties|"pattern"/);
    expect(g).toContain('"nullable":true');
  });

  it('turns nullish into nullable', () => {
    expect(toGeminiSchema({ anyOf: [{ type: 'string' }, { type: 'null' }] })).toEqual({
      type: 'string',
      nullable: true,
    });
    expect(toGeminiSchema({ type: 'object' })).toEqual({ type: 'object', properties: {} });
  });
});

describe('toGeminiContents', () => {
  it('maps user, model tool calls and grouped tool responses', () => {
    const c = toGeminiContents(
      [
        { role: 'user', text: 'When is my follow-up?' },
        {
          role: 'assistant',
          text: '',
          tool_calls: [
            { id: 'a', name: 'get_followups', args: {} },
            { id: 'b', name: 'get_profile_summary', args: {} },
          ],
          provider_parts: null,
        },
        { role: 'tool', tool_call_id: 'a', name: 'get_followups', result: '{"rows":[]}' },
        { role: 'tool', tool_call_id: 'b', name: 'get_profile_summary', result: 'not json' },
      ],
      null,
    );
    expect(c).toHaveLength(3);
    expect(c[1]).toEqual({
      role: 'model',
      parts: [
        { functionCall: { name: 'get_followups', args: {} } },
        { functionCall: { name: 'get_profile_summary', args: {} } },
      ],
    });
    expect((c[2].parts as unknown[]).length).toBe(2);
    expect(JSON.stringify(c[2])).toContain('"text":"not json"');
  });

  it('echoes provider parts (thought signatures) and adds explain context to the last question', () => {
    const c = toGeminiContents(
      [
        { role: 'user', text: 'q1' },
        {
          role: 'assistant',
          text: 'x',
          tool_calls: [],
          provider_parts: [{ text: 'x', thoughtSignature: 'sig' }],
        },
        { role: 'user', text: 'Explain HbA1c' },
      ],
      'HbA1c 7.2 %',
    );
    expect(c[1]).toEqual({ role: 'model', parts: [{ text: 'x', thoughtSignature: 'sig' }] });
    expect(JSON.stringify(c[2])).toContain('HbA1c 7.2 %');
    expect(JSON.stringify(c[0])).not.toContain('HbA1c 7.2');
  });
});

describe('streaming', () => {
  it('collects text, tool calls and usage, skipping thought text', () => {
    const t = emptyTurn();
    expect(
      addGeminiChunk(t, { candidates: [{ content: { parts: [{ text: 'Your next ' }] } }] })
        .textDelta,
    ).toBe('Your next ');
    addGeminiChunk(t, {
      candidates: [
        { content: { parts: [{ text: 'thinking…', thought: true }, { text: 'follow-up' }] } },
      ],
      usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 4 },
    });
    addGeminiChunk(t, {
      candidates: [
        { content: { parts: [{ functionCall: { name: 'list_visits', args: { limit: 3 } } }] } },
      ],
    });
    expect(t.text).toBe('Your next follow-up');
    expect(t.toolCalls).toEqual([{ id: 'call_1', name: 'list_visits', args: { limit: 3 } }]);
    expect(t.parts).toHaveLength(4);
    expect([t.tokensIn, t.tokensOut]).toEqual([10, 4]);
  });

  it('splits SSE data events and keeps partial input', () => {
    const r = splitSse('data: {"a":1}\n\ndata: {"b":2}\n\ndata: {"c"');
    expect(r.events).toEqual(['{"a":1}', '{"b":2}']);
    expect(r.rest).toBe('data: {"c"');
  });
});

describe('protocol and prompt', () => {
  it('validates requests', () => {
    expect(
      assistantRequestSchema.safeParse({
        messages: [{ role: 'user', text: 'hi' }],
        round: 0,
        today: '2026-11-18',
      }).success,
    ).toBe(true);
    expect(
      assistantRequestSchema.safeParse({ messages: [], round: 0, today: '2026-11-18' }).success,
    ).toBe(false);
    expect(
      assistantRequestSchema.safeParse({
        messages: [{ role: 'user', text: 'hi' }],
        round: 99,
        today: '2026-11-18',
      }).success,
    ).toBe(false);
  });
  it('states the safety rules and the citation format', () => {
    const p = assistantSystemPrompt('2026-11-18');
    for (const s of ['[[type:id]]', '108', 'Never diagnose', 'Never invent', 'Talk to your doctor'])
      expect(p).toContain(s);
  });
  it('matches citation refs', () => {
    const found = [...'a [[visit:v-1]] b [[lab_value:l_2]] c [[hospital:x]]'.matchAll(REF_RE)].map(
      (m) => `${m[1]}:${m[2]}`,
    );
    expect(found).toEqual(['visit:v-1', 'lab_value:l_2']);
  });
});
