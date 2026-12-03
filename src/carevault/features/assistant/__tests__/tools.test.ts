/** @jest-environment node */
import { MAX_TOOL_RESULT_CHARS } from '@shared/assistant-tools';

import { memoryDb } from '@cv/test/memoryDb';
import { IDS, seed } from '@cv/test/seed';

import { capRows, runTool, type ToolContext } from '../tools';

type Rows = {
  rows: Record<string, unknown>[];
  truncated?: boolean;
  total?: number;
  [k: string]: unknown;
};

let ctx: ToolContext;
let mother: ToolContext;
beforeAll(() => {
  const { db, raw } = memoryDb();
  seed(raw);
  ctx = { db, profileId: IDS.me };
  mother = { db, profileId: IDS.mother };
});

const run = async (c: ToolContext, name: string, args: unknown) => {
  const r = await runTool(c, name, args);
  expect(r.ok).toBe(true);
  return r.data as Rows;
};
const REF = /^(visit|document|medicine|lab_value|vital|expense):[A-Za-z0-9_-]+$/;

describe('search_records', () => {
  it('finds visits by text in documents and returns refs', async () => {
    const d = await run(ctx, 'search_records', { query: 'Dolo' });
    expect(d.rows.some((r) => r.type === 'visit' && r.ref === `visit:${IDS.v1}`)).toBe(true);
    expect(d.rows.some((r) => r.type === 'medicine' && r.title === 'Dolo 650')).toBe(true);
    d.rows.forEach((r) => expect(String(r.ref)).toMatch(REF));
  });
  it('finds lab tests by alias and respects type filters', async () => {
    const d = await run(ctx, 'search_records', { query: 'glycated hb', types: ['lab_value'] });
    expect(d.rows.length).toBeGreaterThan(0);
    expect(d.rows.every((r) => r.type === 'lab_value')).toBe(true);
  });
  it('never returns another profile’s records and respects the limit', async () => {
    const d = await run(ctx, 'search_records', { query: 'Hypertension' });
    expect(d.rows).toHaveLength(0);
    const m = await run(mother, 'search_records', { query: 'Hypertension' });
    expect(m.rows[0]?.ref).toBe(`visit:${IDS.vMother}`);
    const lim = await run(ctx, 'search_records', { query: 'a', limit: 1 });
    expect(lim.rows.length).toBeLessThanOrEqual(1);
  });
});

describe('list_visits', () => {
  it('lists newest first with OP numbers', async () => {
    const d = await run(ctx, 'list_visits', {});
    expect(d.rows.map((r) => r.date)).toEqual(['2026-10-05', '2026-06-20', '2026-03-12']);
    expect(d.rows[0].op_number).toBe('48990');
  });
  it('filters by hospital, doctor and dates', async () => {
    expect((await run(ctx, 'list_visits', { hospital: 'kerala institute' })).rows).toHaveLength(1);
    expect((await run(ctx, 'list_visits', { doctor: 'Suresh' })).rows).toHaveLength(2);
    expect(
      (await run(ctx, 'list_visits', { date_from: '2026-06-01', date_to: '2026-07-01' })).rows[0]
        .ref,
    ).toBe(`visit:${IDS.v2}`);
  });
  it('is profile-scoped and limited', async () => {
    expect((await run(mother, 'list_visits', {})).rows).toHaveLength(1);
    expect((await run(ctx, 'list_visits', { limit: 1 })).rows).toHaveLength(1);
  });
});

describe('get_visit', () => {
  it('returns documents, medicines and expenses with refs', async () => {
    const d = (await run(ctx, 'get_visit', { visit_id: IDS.v2 })) as unknown as Record<
      string,
      unknown[] | unknown
    >;
    expect(d.found).toBe(true);
    expect((d.medicines as unknown[]).length).toBe(2);
    expect((d.documents as { ref: string }[])[0].ref).toBe('document:doc-2');
    expect((d.expenses as { amount: string }[]).map((e) => e.amount)).toContain('₹1,200');
  });
  it('accepts a visit: prefix', async () => {
    const d = (await run(ctx, 'get_visit', { visit_id: `visit:${IDS.v1}` })) as unknown as {
      found: boolean;
    };
    expect(d.found).toBe(true);
  });
  it('refuses another profile’s visit and caps excerpts at 1,500 chars', async () => {
    const d = (await run(ctx, 'get_visit', { visit_id: IDS.vMother })) as unknown as {
      found: boolean;
    };
    expect(d.found).toBe(false);
    const v = (await run(ctx, 'get_visit', { visit_id: IDS.v1 })) as unknown as {
      documents: { text_excerpt: string }[];
    };
    expect(v.documents[0].text_excerpt.length).toBeLessThanOrEqual(1500);
  });
});

describe('list_medicines', () => {
  it('lists active medicines with their source visit', async () => {
    const d = await run(ctx, 'list_medicines', { status: 'active' });
    expect(d.rows.map((r) => r.name).sort()).toEqual(['Glycomet GP 1', 'Pan 40']);
    expect((d.rows[0].from_visit as { ref: string }).ref).toBe(`visit:${IDS.v2}`);
  });
  it('lists completed ones and matches generic names', async () => {
    expect(
      (await run(ctx, 'list_medicines', { status: 'completed' })).rows.map((r) => r.name),
    ).toEqual(['Dolo 650']);
    expect((await run(ctx, 'list_medicines', { name: 'paracetamol' })).rows).toHaveLength(1);
  });
  it('is profile-scoped', async () => {
    expect((await run(mother, 'list_medicines', {})).rows.map((r) => r.name)).toEqual(['Telma 40']);
    expect((await run(ctx, 'list_medicines', { name: 'Telma' })).rows).toHaveLength(0);
  });
});

describe('get_adherence', () => {
  it('counts taken / skipped / missed in the period', async () => {
    const d = await run(ctx, 'get_adherence', { period: '30d' });
    expect(d.rows[0]).toMatchObject({
      medicine: 'Glycomet GP 1',
      taken: 12,
      skipped: 1,
      missed: 1,
      percent_taken: 86,
    });
  });
  it('filters by medicine (with or without prefix)', async () => {
    expect(
      (await run(ctx, 'get_adherence', { medicine_id: `medicine:${IDS.medPan}`, period: '7d' }))
        .rows,
    ).toHaveLength(0);
    expect(
      (await run(ctx, 'get_adherence', { medicine_id: IDS.medGlycomet, period: '7d' })).rows,
    ).toHaveLength(1);
  });
  it('is profile-scoped', async () => {
    expect((await run(mother, 'get_adherence', { period: '90d' })).rows).toHaveLength(0);
  });
});

describe('get_lab_values', () => {
  it('returns a test history oldest first with range and flag', async () => {
    const d = await run(ctx, 'get_lab_values', { test_code: 'HBA1C' });
    expect(d.rows.map((r) => r.value)).toEqual([6.8, 7.2, 6.5]);
    expect(d.rows[1]).toMatchObject({
      flag: 'high',
      report_range: '4-5.6',
      visit_ref: `visit:${IDS.v2}`,
    });
  });
  it('maps names to codes and filters dates', async () => {
    expect(
      (
        await run(ctx, 'get_lab_values', {
          test_name: 'glycated hemoglobin',
          date_from: '2026-06-01',
        })
      ).rows,
    ).toHaveLength(2);
    expect((await run(ctx, 'get_lab_values', { test_name: 'HIV' })).rows[0].value).toBe(
      'Non-reactive',
    );
  });
  it('is profile-scoped', async () => {
    expect((await run(ctx, 'get_lab_values', { test_code: 'HB' })).rows).toHaveLength(0);
    expect((await run(mother, 'get_lab_values', { test_code: 'HB' })).rows).toHaveLength(1);
  });
});

describe('get_vitals', () => {
  it('returns raw BP readings with both values and refs', async () => {
    const d = await run(ctx, 'get_vitals', { type: 'bp' });
    expect(d.rows).toHaveLength(3);
    expect(d.rows[0]).toMatchObject({ value: 130, value_2: 85 });
    expect(String(d.rows[0].ref)).toMatch(REF);
  });
  it('averages per week', async () => {
    const d = await run(ctx, 'get_vitals', { type: 'bp', aggregate: 'weekly_avg' });
    expect(d.rows.reduce((s, r) => s + Number(r.readings), 0)).toBe(3);
  });
  it('filters by date and profile', async () => {
    expect(
      (await run(ctx, 'get_vitals', { type: 'bp', date_from: '2026-11-12' })).rows,
    ).toHaveLength(1);
    expect((await run(mother, 'get_vitals', { type: 'bp' })).rows).toHaveLength(0);
  });
});

describe('get_expenses', () => {
  it('totals by category in rupees', async () => {
    const d = await run(ctx, 'get_expenses', { group_by: 'category' });
    expect(d.total).toBe('₹1,840.5');
    expect(d.rows.find((r) => r.category === 'lab')?.total).toBe('₹1,200');
  });
  it('groups by month and hospital', async () => {
    expect(
      (await run(ctx, 'get_expenses', { group_by: 'month' })).rows.map((r) => r.month),
    ).toEqual(['2026-03', '2026-06', '2026-10']);
    expect((await run(ctx, 'get_expenses', { group_by: 'hospital' })).rows).toHaveLength(2);
  });
  it('filters dates and profile', async () => {
    expect(
      (await run(ctx, 'get_expenses', { group_by: 'month', date_from: '2026-10-01' })).total,
    ).toBe('₹10');
    expect((await run(mother, 'get_expenses', { group_by: 'category' })).total).toBe('₹200');
  });
});

describe('get_followups', () => {
  it('lists upcoming follow-ups with refs', async () => {
    const d = await run(ctx, 'get_followups', { upcoming_only: false });
    expect(d.rows).toHaveLength(1);
    expect(d.rows[0]).toMatchObject({
      follow_up_date: '2026-12-02',
      hospital: 'Kerala Institute of Medical Sciences',
      ref: `visit:${IDS.v2}`,
    });
  });
  it('defaults to upcoming only', async () => {
    const r = await runTool(ctx, 'get_followups', {});
    expect(r.ok).toBe(true);
  });
  it('is profile-scoped', async () => {
    expect((await run(mother, 'get_followups', { upcoming_only: false })).rows).toHaveLength(0);
  });
});

describe('get_profile_summary', () => {
  it('returns health facts without name or phone', async () => {
    const d = (await run(ctx, 'get_profile_summary', {})) as unknown as Record<string, unknown>;
    expect(d).toMatchObject({
      blood_group: 'B+',
      allergies: 'Penicillin',
      chronic_conditions: 'Type 2 diabetes',
    });
    expect(JSON.stringify(d)).not.toMatch(/Asha|9895011122/);
  });
  it('computes age', async () => {
    const d = (await runTool({ ...ctx, now: new Date('2026-11-18') }, 'get_profile_summary', {}))
      .data as { age: number };
    expect(d.age).toBe(34);
  });
  it('is scoped to the selected profile', async () => {
    expect(
      ((await run(mother, 'get_profile_summary', {})) as unknown as { blood_group: string })
        .blood_group,
    ).toBe('O+');
  });
});

describe('list_hospitals_doctors', () => {
  it('lists hospitals with the latest OP number', async () => {
    const d = await run(ctx, 'list_hospitals_doctors', { kind: 'hospitals' });
    expect(d.rows.find((r) => r.name === 'Taluk Hospital Ottapalam')).toMatchObject({
      latest_op_number: '48990',
      visits: 2,
    });
  });
  it('lists doctors with department', async () => {
    const d = await run(ctx, 'list_hospitals_doctors', { kind: 'doctors' });
    expect(d.rows.map((r) => r.name).sort()).toEqual(['Dr. Anitha K', 'Dr. Suresh Kumar']);
  });
  it('uses only this profile’s OP numbers', async () => {
    const d = await run(mother, 'list_hospitals_doctors', { kind: 'hospitals' });
    expect(d.rows[0].latest_op_number).toBe('50001');
  });
});

describe('runTool safety', () => {
  it('rejects unknown tools and invalid arguments without throwing', async () => {
    expect(await runTool(ctx, 'drop_tables', {})).toMatchObject({
      ok: false,
      error: 'unknown_tool',
    });
    expect(await runTool(ctx, 'get_vitals', { type: 'mood' })).toMatchObject({
      ok: false,
      error: 'invalid_args',
    });
    expect(await runTool(ctx, 'search_records', { query: 'x', limit: 500 })).toMatchObject({
      ok: false,
      error: 'invalid_args',
    });
  });
  it('truncates large results and says so', () => {
    const big = Array.from({ length: 2000 }, (_, i) => ({ i, text: 'x'.repeat(50) }));
    const r = capRows(big);
    expect(r.truncated).toBe(true);
    expect(JSON.stringify(r.data).length).toBeLessThanOrEqual(MAX_TOOL_RESULT_CHARS);
    expect((r.data as { total: number }).total).toBe(2000);
  });
});
