/** @jest-environment node */
import type { AssistantReply, AssistantRequest } from '@shared/assistant-protocol';

import { memoryDb } from '@cv/test/memoryDb';
import { IDS, seed } from '@cv/test/seed';

import { collectRefs, displayText, validateCitations } from '../citations';
import { runQuestion, type Transport } from '../runner';
import { buildSuggestions, loadSuggestionFacts } from '../suggestions';
import type { ToolContext } from '../tools';

const reply = (p: Partial<AssistantReply>): AssistantReply => ({
  text: '',
  tool_calls: [],
  provider_parts: null,
  model: 'gemini-test',
  tokens_in: 5,
  tokens_out: 3,
  turns_left: 29,
  ...p,
});
const profile = { name: 'Asha Menon', phone: '9895011122' };

let ctx: ToolContext;
beforeAll(() => {
  const { db, raw } = memoryDb();
  seed(raw);
  ctx = { db, profileId: IDS.me };
});

/** Fake transport: plays scripted replies and records requests. */
function script(replies: ((req: AssistantRequest) => AssistantReply)[]) {
  const seen: AssistantRequest[] = [];
  const t: Transport = async (req, onDelta) => {
    seen.push(JSON.parse(JSON.stringify(req)) as AssistantRequest);
    const r = replies[Math.min(seen.length - 1, replies.length - 1)](req);
    if (r.text) onDelta(r.text);
    return r;
  };
  return { t, seen };
}

describe('runQuestion', () => {
  it('runs a tool locally, sends only the redacted result, and keeps valid citations', async () => {
    const { t, seen } = script([
      () => reply({ tool_calls: [{ id: 'c1', name: 'get_visit', args: { visit_id: IDS.v1 } }] }),
      () =>
        reply({
          text: `You saw Dr. Suresh Kumar on 12 Mar 2026 [[visit:${IDS.v1}]] and got Dolo 650 [[medicine:${IDS.medDolo}]].`,
        }),
    ]);
    const statuses: string[] = [];
    const out = await runQuestion({
      question: 'What happened at my March visit?',
      history: [],
      ctx,
      profile,
      transport: t,
      today: '2026-11-18',
      onStatus: (s) => statuses.push(s),
    });
    expect(out.citations.map((c) => `${c.type}:${c.id}`)).toEqual([
      `visit:${IDS.v1}`,
      `medicine:${IDS.medDolo}`,
    ]);
    expect(out.hadInvalid).toBe(false);
    expect(statuses).toContain('Opening the visit…');
    expect(seen[1].round).toBe(1);
    const toolMsg = seen[1].messages.find((m) => m.role === 'tool');
    expect(toolMsg && 'result' in toolMsg ? toolMsg.result : '').not.toMatch(
      /Asha|Menon|9895011122/,
    );
    expect(out.tools[0].ok).toBe(true);
  });

  it('drops invented citations and flags the answer', async () => {
    const { t } = script([
      () => reply({ tool_calls: [{ id: 'c1', name: 'list_visits', args: { limit: 1 } }] }),
      () =>
        reply({
          text: `Last visit [[visit:${IDS.v3}]] and an invented one [[visit:does-not-exist]].`,
        }),
    ]);
    const out = await runQuestion({
      question: 'Last visit?',
      history: [],
      ctx,
      profile,
      transport: t,
      today: '2026-11-18',
    });
    expect(out.hadInvalid).toBe(true);
    expect(out.text).not.toContain('does-not-exist');
    expect(out.citations).toHaveLength(1);
  });

  it('stops after the maximum number of tool rounds', async () => {
    const { t, seen } = script([
      () =>
        reply({
          tool_calls: [{ id: 'x', name: 'get_followups', args: {} }],
          text: 'Partial answer',
        }),
    ]);
    const out = await runQuestion({
      question: 'loop',
      history: [],
      ctx,
      profile,
      transport: t,
      today: '2026-11-18',
    });
    expect(seen).toHaveLength(6);
    expect(seen[5].round).toBe(5);
    expect(out.rounds).toBe(6);
    expect(out.tools).toHaveLength(5);
  });

  it('reports tool errors and invalid or unknown tools back to the model without crashing', async () => {
    const { t, seen } = script([
      () =>
        reply({
          tool_calls: [
            { id: 'a', name: 'get_vitals', args: { type: 'mood' } },
            { id: 'b', name: 'delete_everything', args: {} },
          ],
        }),
      () => reply({ text: 'I could not find that in your records.' }),
    ]);
    const out = await runQuestion({
      question: 'x',
      history: [],
      ctx,
      profile,
      transport: t,
      today: '2026-11-18',
    });
    const results = seen[1].messages
      .filter((m) => m.role === 'tool')
      .map((m) => ('result' in m ? m.result : ''));
    expect(results[0]).toContain('Invalid arguments');
    expect(results[1]).toContain('Unknown tool');
    expect(out.tools.every((x) => !x.ok)).toBe(true);
    expect(out.citations).toEqual([]);
  });

  it('redacts the explain context too', async () => {
    const { t, seen } = script([() => reply({ text: 'ok' })]);
    await runQuestion({
      question: 'Explain',
      history: [],
      ctx,
      profile,
      transport: t,
      today: '2026-11-18',
      context: 'Report of Asha Menon, ph 9895011122',
    });
    expect(seen[0].context).not.toMatch(/Asha|9895011122/);
  });
});

describe('citations', () => {
  it('collects refs from nested results with labels', () => {
    const refs = collectRefs([
      {
        rows: [
          {
            date: '2026-03-12',
            hospital: 'Taluk',
            ref: 'visit:v1',
            from_visit: { ref: 'visit:v2' },
          },
        ],
      },
      { test: 'HbA1c', date: '2026-06-18', ref: 'lab_value:l1', visit_ref: 'visit:v3' },
    ]);
    expect([...refs.keys()].sort()).toEqual(['lab_value:l1', 'visit:v1', 'visit:v2', 'visit:v3']);
    expect(refs.get('visit:v1')?.label).toBe('Visit · 12 Mar 2026 · Taluk');
    expect(refs.get('lab_value:l1')?.label).toBe('Lab · HbA1c · 18 Jun 2026');
  });
  it('numbers chips in order of first mention', () => {
    const known = collectRefs([{ ref: 'visit:a' }, { ref: 'visit:b' }]);
    const v = validateCitations('B [[visit:b]] then A [[visit:a]] and B again [[visit:b]].', known);
    expect(displayText(v.text, v.citations)).toBe('B [1] then A [2] and B again [1].');
  });
});

describe('suggested questions', () => {
  it('are built from the person’s real data', async () => {
    const facts = await loadSuggestionFacts(ctx.db, IDS.me);
    const s = buildSuggestions(facts);
    expect(s).toContain('Which medicines am I taking now?');
    expect(s).toContain('Show my sugar levels this year');
    expect(s).toContain('How much did I spend on healthcare in 2026?');
    expect(s.some((q) => q.includes('Taluk Hospital Ottapalam'))).toBe(true);
  });
  it('fall back to one generic question for an empty profile', () => {
    expect(
      buildSuggestions({
        hasFollowUp: false,
        topHospital: null,
        activeMedicines: 0,
        trackedTest: null,
        hasSugarReadings: false,
        spendYear: null,
      }),
    ).toEqual(['What can you help me with?']);
  });
});
