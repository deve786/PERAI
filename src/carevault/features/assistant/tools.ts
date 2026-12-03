import { MAX_TOOL_RESULT_CHARS, toolArgs, type ToolName } from '@shared/assistant-tools';
import { and, asc, desc, eq, gte, inArray, isNull, like, lte, or, sql } from 'drizzle-orm';
import { z } from 'zod';

import type { Db } from '@cv/db/client';
import {
  doctors,
  documents,
  doseLogs,
  expenses,
  hospitals,
  labValues,
  medicines,
  profiles,
  visits,
  vitals,
  voiceNotes,
} from '@cv/db/schema';
import { findLabTest } from '@cv/db/seeds/labTests';
import { todayIso } from '@cv/lib/dates';

import { buildFtsQuery } from '../search/query';
import { ageFrom } from '../summary/model';
import { aggregate } from '../vitals/model';

export interface ToolResult {
  ok: boolean;
  /** JSON-serialisable payload sent (after redaction) to the model. */
  data: unknown;
  truncated: boolean;
  error?: string;
}

export interface ToolContext {
  db: Db;
  /** Every tool is scoped to this profile. */
  profileId: string;
  now?: Date;
}

const rupees = (paise: number): string =>
  `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const like_ = (s: string) => `%${s.replace(/[%_]/g, '')}%`;
const daysAgo = (now: Date, n: number) => new Date(now.getTime() - n * 86_400_000);

/** Caps a list so the JSON stays under the size limit; marks it truncated. */
export function capRows<T>(
  rows: T[],
  extra: Record<string, unknown> = {},
): { data: unknown; truncated: boolean } {
  let list = rows;
  let truncated = false;
  while (
    list.length > 0 &&
    JSON.stringify({ ...extra, rows: list }).length > MAX_TOOL_RESULT_CHARS
  ) {
    list = list.slice(0, Math.max(0, Math.floor(list.length * 0.75)));
    truncated = true;
  }
  return {
    data: { ...extra, rows: list, ...(truncated ? { truncated: true, total: rows.length } : {}) },
    truncated,
  };
}

const visitRef = (id: string) => `visit:${id}`;

type Handler = (ctx: ToolContext, args: never) => Promise<{ data: unknown; truncated: boolean }>;

// -------------------------------------------------------------------- tools

async function search_records(ctx: ToolContext, a: z.infer<typeof toolArgs.search_records>) {
  const { db, profileId } = ctx;
  const limit = a.limit ?? 10;
  const types = a.types?.length ? a.types : ['visit', 'medicine', 'lab_value'];
  const out: Record<string, unknown>[] = [];

  if (types.includes('visit') || types.includes('document')) {
    const match = buildFtsQuery(a.query);
    if (match) {
      const hits = await db.all<{ id: string; snippet: string }>(sql`
        SELECT visit_id AS id, snippet(search_index, 1, '', '', '…', 12) AS snippet
        FROM search_index WHERE search_index MATCH ${match} ORDER BY rank LIMIT 50`);
      if (hits.length) {
        const rows = await db
          .select({
            id: visits.id,
            date: visits.visitDate,
            hospital: hospitals.name,
            doctor: doctors.name,
            diagnosis: visits.diagnosis,
          })
          .from(visits)
          .leftJoin(hospitals, eq(hospitals.id, visits.hospitalId))
          .leftJoin(doctors, eq(doctors.id, visits.doctorId))
          .where(
            and(
              eq(visits.profileId, profileId),
              isNull(visits.deletedAt),
              inArray(
                visits.id,
                hits.map((h) => h.id),
              ),
              a.date_from ? gte(visits.visitDate, a.date_from) : undefined,
              a.date_to ? lte(visits.visitDate, a.date_to) : undefined,
            ),
          );
        const byId = new Map(rows.map((r) => [r.id, r]));
        for (const h of hits) {
          const r = byId.get(h.id);
          if (r)
            out.push({
              type: 'visit',
              date: r.date,
              title: [r.hospital, r.doctor].filter(Boolean).join(' · ') || 'Visit',
              snippet: h.snippet,
              ref: visitRef(r.id),
            });
        }
      }
    }
  }
  if (types.includes('medicine')) {
    const meds = await db
      .select()
      .from(medicines)
      .where(
        and(
          eq(medicines.profileId, profileId),
          isNull(medicines.deletedAt),
          or(like(medicines.name, like_(a.query)), like(medicines.genericName, like_(a.query))),
        ),
      )
      .limit(limit);
    for (const m of meds)
      out.push({
        type: 'medicine',
        date: m.startDate,
        title: m.name,
        snippet: [m.strength, m.frequencyPattern, m.status].filter(Boolean).join(' · '),
        ref: `medicine:${m.id}`,
      });
  }
  if (types.includes('lab_value')) {
    const code = findLabTest(a.query)?.code;
    const labs = await db
      .select()
      .from(labValues)
      .where(
        and(
          eq(labValues.profileId, profileId),
          isNull(labValues.deletedAt),
          code
            ? or(eq(labValues.testCode, code), like(labValues.testNameRaw, like_(a.query)))
            : like(labValues.testNameRaw, like_(a.query)),
        ),
      )
      .orderBy(desc(labValues.testedOn))
      .limit(limit);
    for (const l of labs)
      out.push({
        type: 'lab_value',
        date: l.testedOn,
        title: l.testNameRaw,
        snippet: `${l.valueNumeric ?? l.valueText ?? ''} ${l.unit ?? ''} (${l.flag})`.trim(),
        ref: `lab_value:${l.id}`,
      });
  }
  return capRows(out.slice(0, limit));
}

async function list_visits(ctx: ToolContext, a: z.infer<typeof toolArgs.list_visits>) {
  const rows = await ctx.db
    .select({ v: visits, hospital: hospitals.name, doctor: doctors.name })
    .from(visits)
    .leftJoin(hospitals, eq(hospitals.id, visits.hospitalId))
    .leftJoin(doctors, eq(doctors.id, visits.doctorId))
    .where(
      and(
        eq(visits.profileId, ctx.profileId),
        isNull(visits.deletedAt),
        a.hospital ? like(hospitals.name, like_(a.hospital)) : undefined,
        a.doctor ? like(doctors.name, like_(a.doctor)) : undefined,
        a.department ? like(visits.department, like_(a.department)) : undefined,
        a.date_from ? gte(visits.visitDate, a.date_from) : undefined,
        a.date_to ? lte(visits.visitDate, a.date_to) : undefined,
        a.visit_type ? eq(visits.visitType, a.visit_type) : undefined,
      ),
    )
    .orderBy(desc(visits.visitDate))
    .limit(a.limit ?? 20);
  return capRows(
    rows.map((r) => ({
      date: r.v.visitDate,
      hospital: r.hospital,
      doctor: r.doctor,
      department: r.v.department,
      op_number: r.v.opNumber,
      visit_type: r.v.visitType,
      reason: r.v.reason,
      diagnosis: r.v.diagnosis,
      follow_up_date: r.v.followUpDate,
      ref: visitRef(r.v.id),
    })),
  );
}

async function get_visit(ctx: ToolContext, a: z.infer<typeof toolArgs.get_visit>) {
  const id = a.visit_id.replace(/^visit:/, '');
  const r = await ctx.db
    .select({ v: visits, hospital: hospitals.name, doctor: doctors.name })
    .from(visits)
    .leftJoin(hospitals, eq(hospitals.id, visits.hospitalId))
    .leftJoin(doctors, eq(doctors.id, visits.doctorId))
    .where(and(eq(visits.id, id), eq(visits.profileId, ctx.profileId), isNull(visits.deletedAt)))
    .get();
  if (!r?.v?.id)
    return {
      data: { found: false, message: 'No such visit in this person’s records.' },
      truncated: false,
    };
  const [docs, meds, exps, notes] = await Promise.all([
    ctx.db
      .select()
      .from(documents)
      .where(and(eq(documents.visitId, id), isNull(documents.deletedAt))),
    ctx.db
      .select()
      .from(medicines)
      .where(and(eq(medicines.visitId, id), isNull(medicines.deletedAt))),
    ctx.db
      .select()
      .from(expenses)
      .where(and(eq(expenses.visitId, id), isNull(expenses.deletedAt))),
    ctx.db
      .select()
      .from(voiceNotes)
      .where(and(eq(voiceNotes.visitId, id), isNull(voiceNotes.deletedAt))),
  ]);
  const data = {
    found: true,
    ref: visitRef(id),
    date: r.v.visitDate,
    hospital: r.hospital,
    doctor: r.doctor,
    department: r.v.department,
    op_number: r.v.opNumber,
    visit_type: r.v.visitType,
    reason: r.v.reason,
    diagnosis: r.v.diagnosis,
    notes: r.v.notes,
    follow_up_date: r.v.followUpDate,
    documents: docs.map((d) => ({
      type: d.type,
      text_excerpt: (d.ocrText ?? '').slice(0, 1500),
      ref: `document:${d.id}`,
    })),
    medicines: meds.map((m) => ({
      name: m.name,
      strength: m.strength,
      pattern: m.frequencyPattern,
      status: m.status,
      ref: `medicine:${m.id}`,
    })),
    expenses: exps.map((e) => ({
      category: e.category,
      amount: rupees(e.amount),
      ref: `expense:${e.id}`,
    })),
    voice_notes: notes.map((n) => ({
      title: n.title,
      transcript: (n.transcript ?? '').slice(0, 1500),
    })),
  };
  // A single visit: trim long excerpts first if it is still too big.
  let json = JSON.stringify(data);
  let truncated = false;
  while (
    json.length > MAX_TOOL_RESULT_CHARS &&
    data.documents.some((d) => d.text_excerpt.length > 200)
  ) {
    data.documents.forEach(
      (d) => (d.text_excerpt = d.text_excerpt.slice(0, Math.floor(d.text_excerpt.length / 2))),
    );
    json = JSON.stringify(data);
    truncated = true;
  }
  return { data: truncated ? { ...data, truncated: true } : data, truncated };
}

async function list_medicines(ctx: ToolContext, a: z.infer<typeof toolArgs.list_medicines>) {
  const status = a.status ?? 'all';
  const rows = await ctx.db
    .select({ m: medicines, visitDate: visits.visitDate, hospital: hospitals.name })
    .from(medicines)
    .leftJoin(visits, eq(visits.id, medicines.visitId))
    .leftJoin(hospitals, eq(hospitals.id, visits.hospitalId))
    .where(
      and(
        eq(medicines.profileId, ctx.profileId),
        isNull(medicines.deletedAt),
        status === 'active'
          ? inArray(medicines.status, ['active', 'paused'])
          : status === 'completed'
            ? inArray(medicines.status, ['completed', 'stopped'])
            : undefined,
        a.name
          ? or(like(medicines.name, like_(a.name)), like(medicines.genericName, like_(a.name)))
          : undefined,
        a.date_from
          ? or(gte(medicines.endDate, a.date_from), isNull(medicines.endDate))
          : undefined,
        a.date_to ? lte(medicines.startDate, a.date_to) : undefined,
      ),
    )
    .orderBy(desc(medicines.startDate));
  return capRows(
    rows.map(({ m, visitDate, hospital }) => ({
      name: m.name,
      generic: m.genericName,
      strength: m.strength,
      pattern: m.isSos ? 'as needed (SOS)' : m.frequencyPattern,
      food: m.foodTiming,
      start: m.startDate,
      end: m.endDate,
      status: m.status,
      from_visit: m.visitId ? { date: visitDate, hospital, ref: visitRef(m.visitId) } : null,
      ref: `medicine:${m.id}`,
    })),
  );
}

async function get_adherence(ctx: ToolContext, a: z.infer<typeof toolArgs.get_adherence>) {
  const now = ctx.now ?? new Date();
  const days = a.period === '7d' ? 7 : a.period === '90d' ? 90 : 30;
  const medId = a.medicine_id?.replace(/^medicine:/, '');
  const rows = await ctx.db
    .select({ status: doseLogs.status, medicineId: doseLogs.medicineId, name: medicines.name })
    .from(doseLogs)
    .innerJoin(medicines, eq(medicines.id, doseLogs.medicineId))
    .where(
      and(
        eq(doseLogs.profileId, ctx.profileId),
        isNull(doseLogs.deletedAt),
        medId ? eq(doseLogs.medicineId, medId) : undefined,
        gte(doseLogs.scheduledAt, daysAgo(now, days).toISOString()),
        lte(doseLogs.scheduledAt, now.toISOString()),
      ),
    );
  const per = new Map<string, { name: string; taken: number; skipped: number; missed: number }>();
  for (const r of rows) {
    const p = per.get(r.medicineId) ?? { name: r.name, taken: 0, skipped: 0, missed: 0 };
    if (r.status === 'taken') p.taken++;
    else if (r.status === 'skipped') p.skipped++;
    else if (r.status === 'missed') p.missed++;
    per.set(r.medicineId, p);
  }
  return capRows(
    [...per.entries()].map(([id, p]) => {
      const total = p.taken + p.skipped + p.missed;
      return {
        medicine: p.name,
        ...p,
        percent_taken: total ? Math.round((p.taken / total) * 100) : null,
        ref: `medicine:${id}`,
      };
    }),
    { period_days: days },
  );
}

async function get_lab_values(ctx: ToolContext, a: z.infer<typeof toolArgs.get_lab_values>) {
  const code =
    a.test_code?.toUpperCase() ?? (a.test_name ? findLabTest(a.test_name)?.code : undefined);
  const rows = await ctx.db
    .select()
    .from(labValues)
    .where(
      and(
        eq(labValues.profileId, ctx.profileId),
        isNull(labValues.deletedAt),
        code
          ? eq(labValues.testCode, code)
          : a.test_name
            ? like(labValues.testNameRaw, like_(a.test_name))
            : undefined,
        a.date_from ? gte(labValues.testedOn, a.date_from) : undefined,
        a.date_to ? lte(labValues.testedOn, a.date_to) : undefined,
      ),
    )
    .orderBy(asc(labValues.testedOn));
  return capRows(
    rows.map((l) => ({
      test: l.testNameRaw,
      code: l.testCode,
      date: l.testedOn,
      value: l.valueNumeric ?? l.valueText,
      unit: l.unit,
      report_range:
        l.refText ??
        (l.refLow !== null || l.refHigh !== null ? `${l.refLow ?? ''}-${l.refHigh ?? ''}` : null),
      flag: l.flag,
      ref: `lab_value:${l.id}`,
      ...(l.visitId ? { visit_ref: visitRef(l.visitId) } : {}),
    })),
  );
}

async function get_vitals(ctx: ToolContext, a: z.infer<typeof toolArgs.get_vitals>) {
  const rows = await ctx.db
    .select()
    .from(vitals)
    .where(
      and(
        eq(vitals.profileId, ctx.profileId),
        eq(vitals.type, a.type),
        isNull(vitals.deletedAt),
        a.date_from
          ? gte(vitals.measuredAt, new Date(`${a.date_from}T00:00:00`).toISOString())
          : undefined,
        a.date_to
          ? lte(vitals.measuredAt, new Date(`${a.date_to}T23:59:59`).toISOString())
          : undefined,
      ),
    )
    .orderBy(asc(vitals.measuredAt));
  const mode = a.aggregate ?? 'none';
  if (mode !== 'none') {
    return capRows(
      aggregate(rows, mode).map((g) => ({
        period: g.key,
        average: g.value1,
        average_2: g.value2,
        readings: g.count,
      })),
      { type: a.type, unit: rows[0]?.unit ?? null },
    );
  }
  return capRows(
    rows.map((v) => ({
      at: v.measuredAt,
      value: v.value1,
      value_2: v.value2,
      unit: v.unit,
      context: v.context,
      ref: `vital:${v.id}`,
    })),
    { type: a.type },
  );
}

async function get_expenses(ctx: ToolContext, a: z.infer<typeof toolArgs.get_expenses>) {
  const rows = await ctx.db
    .select({ e: expenses, hospital: hospitals.name })
    .from(expenses)
    .leftJoin(visits, eq(visits.id, expenses.visitId))
    .leftJoin(hospitals, eq(hospitals.id, visits.hospitalId))
    .where(
      and(
        eq(expenses.profileId, ctx.profileId),
        isNull(expenses.deletedAt),
        a.date_from ? gte(expenses.paidOn, a.date_from) : undefined,
        a.date_to ? lte(expenses.paidOn, a.date_to) : undefined,
      ),
    );
  const groups = new Map<string, number>();
  for (const { e, hospital } of rows) {
    const key =
      a.group_by === 'month'
        ? e.paidOn.slice(0, 7)
        : a.group_by === 'category'
          ? e.category
          : (hospital ?? 'Unknown hospital');
    groups.set(key, (groups.get(key) ?? 0) + e.amount);
  }
  const total = rows.reduce((s, r) => s + r.e.amount, 0);
  return capRows(
    [...groups.entries()]
      .sort(([x], [y]) => x.localeCompare(y))
      .map(([key, paise]) => ({ [a.group_by]: key, total: rupees(paise), total_paise: paise })),
    { total: rupees(total), currency: 'INR' },
  );
}

async function get_followups(ctx: ToolContext, a: z.infer<typeof toolArgs.get_followups>) {
  const today = todayIso();
  const rows = await ctx.db
    .select({ v: visits, hospital: hospitals.name, doctor: doctors.name })
    .from(visits)
    .leftJoin(hospitals, eq(hospitals.id, visits.hospitalId))
    .leftJoin(doctors, eq(doctors.id, visits.doctorId))
    .where(
      and(
        eq(visits.profileId, ctx.profileId),
        isNull(visits.deletedAt),
        sql`${visits.followUpDate} IS NOT NULL`,
        a.upcoming_only ? gte(visits.followUpDate, today) : undefined,
      ),
    )
    .orderBy(asc(visits.followUpDate));
  return capRows(
    rows.map((r) => ({
      follow_up_date: r.v.followUpDate,
      hospital: r.hospital,
      doctor: r.doctor,
      op_number: r.v.opNumber,
      from_visit_date: r.v.visitDate,
      ref: visitRef(r.v.id),
    })),
    { today },
  );
}

async function get_profile_summary(ctx: ToolContext) {
  const p = await ctx.db.select().from(profiles).where(eq(profiles.id, ctx.profileId)).get();
  if (!p) return { data: { found: false }, truncated: false };
  // No name, phone or photo: only what helps answer health questions.
  return {
    data: {
      age: ageFrom(p.dob, ctx.now),
      sex: p.gender,
      blood_group: p.bloodGroup,
      allergies: p.allergies,
      chronic_conditions: p.chronicConditions,
      relation: p.relation,
    },
    truncated: false,
  };
}

async function list_hospitals_doctors(
  ctx: ToolContext,
  a: z.infer<typeof toolArgs.list_hospitals_doctors>,
) {
  const rows = await ctx.db
    .select({
      hospitalId: visits.hospitalId,
      hospital: hospitals.name,
      place: hospitals.place,
      doctorId: visits.doctorId,
      doctor: doctors.name,
      dept: doctors.department,
      date: visits.visitDate,
      op: visits.opNumber,
      id: visits.id,
    })
    .from(visits)
    .leftJoin(hospitals, eq(hospitals.id, visits.hospitalId))
    .leftJoin(doctors, eq(doctors.id, visits.doctorId))
    .where(and(eq(visits.profileId, ctx.profileId), isNull(visits.deletedAt)))
    .orderBy(desc(visits.visitDate));
  if (a.kind === 'hospitals') {
    const seen = new Map<string, Record<string, unknown>>();
    for (const r of rows) {
      if (!r.hospitalId || seen.has(r.hospitalId)) {
        if (r.hospitalId) (seen.get(r.hospitalId) as { visits: number }).visits++;
        continue;
      }
      seen.set(r.hospitalId, {
        name: r.hospital,
        place: r.place,
        latest_op_number: r.op,
        last_visit: r.date,
        visits: 1,
        last_visit_ref: visitRef(r.id),
      });
    }
    return capRows([...seen.values()]);
  }
  const seen = new Map<string, Record<string, unknown>>();
  for (const r of rows) {
    if (!r.doctorId || seen.has(r.doctorId)) continue;
    seen.set(r.doctorId, {
      name: r.doctor,
      department: r.dept,
      hospital: r.hospital,
      last_visit: r.date,
      last_visit_ref: visitRef(r.id),
    });
  }
  return capRows([...seen.values()]);
}

const HANDLERS: Record<ToolName, Handler> = {
  search_records: search_records as Handler,
  list_visits: list_visits as Handler,
  get_visit: get_visit as Handler,
  list_medicines: list_medicines as Handler,
  get_adherence: get_adherence as Handler,
  get_lab_values: get_lab_values as Handler,
  get_vitals: get_vitals as Handler,
  get_expenses: get_expenses as Handler,
  get_followups: get_followups as Handler,
  get_profile_summary: get_profile_summary as Handler,
  list_hospitals_doctors: list_hospitals_doctors as Handler,
};

/** Validates the model's arguments with zod and runs the tool on the phone. Never throws. */
export async function runTool(
  ctx: ToolContext,
  name: string,
  rawArgs: unknown,
): Promise<ToolResult> {
  if (!(name in toolArgs))
    return {
      ok: false,
      data: { error: `Unknown tool ${name}` },
      truncated: false,
      error: 'unknown_tool',
    };
  const schema = toolArgs[name as ToolName];
  const parsed = schema.safeParse(rawArgs ?? {});
  if (!parsed.success) {
    const msg = parsed.error.issues
      .map((i) => `${i.path.join('.') || 'args'}: ${i.message}`)
      .join('; ');
    return {
      ok: false,
      data: { error: `Invalid arguments: ${msg}` },
      truncated: false,
      error: 'invalid_args',
    };
  }
  try {
    const r = await HANDLERS[name as ToolName](ctx, parsed.data as never);
    return { ok: true, data: r.data, truncated: r.truncated };
  } catch (e) {
    return {
      ok: false,
      data: { error: 'The tool failed on the phone.' },
      truncated: false,
      error:
        e instanceof Error
          ? `${e.message.slice(0, 80)}${e.cause instanceof Error ? ` (${e.cause.message})` : ''}`
          : 'tool_failed',
    };
  }
}
