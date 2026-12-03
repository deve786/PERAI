import { sql, type SQL } from 'drizzle-orm';

import type { Db } from '@cv/db/client';

/** Drizzle handle or an open transaction — both expose `run` and `all`. */
type Runner = Pick<Db, 'run' | 'all'>;

/** SELECT producing (visit_id, content) for the live visits matching `where`. */
function contentSelect(where: SQL): SQL {
  return sql`
    SELECT v.id,
      trim(
        coalesce(v.op_number, '') || ' ' ||
        coalesce(h.name, '') || ' ' ||
        coalesce(h.place, '') || ' ' ||
        coalesce(d.name, '') || ' ' ||
        coalesce(v.department, '') || ' ' ||
        coalesce(v.reason, '') || ' ' ||
        coalesce(v.diagnosis, '') || ' ' ||
        coalesce(v.notes, '') || ' ' ||
        coalesce((
          SELECT group_concat(t.name, ' ') FROM visit_tags vt
          JOIN tags t ON t.id = vt.tag_id
          WHERE vt.visit_id = v.id AND vt.deleted_at IS NULL AND t.deleted_at IS NULL
        ), '') || ' ' ||
        coalesce((
          SELECT group_concat(coalesce(m.name, '') || ' ' || coalesce(m.generic_name, ''), ' ') FROM medicines m
          WHERE m.visit_id = v.id AND m.deleted_at IS NULL
        ), '') || ' ' ||
        coalesce((
          SELECT group_concat(coalesce(vn.title, '') || ' ' || coalesce(vn.transcript, ''), ' ') FROM voice_notes vn
          WHERE vn.visit_id = v.id AND vn.deleted_at IS NULL
        ), '') || ' ' ||
        coalesce((
          SELECT group_concat(se.symptom || ' ' || coalesce(se.note, ''), ' ') FROM symptom_entries se
          WHERE se.linked_visit_id = v.id AND se.deleted_at IS NULL
        ), '') || ' ' ||
        coalesce((
          SELECT group_concat(lv.test_name_raw, ' ') FROM lab_values lv
          WHERE lv.visit_id = v.id AND lv.deleted_at IS NULL
        ), '') || ' ' ||
        coalesce((
          SELECT group_concat(doc.ocr_text, ' ') FROM documents doc
          WHERE doc.visit_id = v.id AND doc.deleted_at IS NULL AND doc.ocr_text IS NOT NULL
        ), '')
      )
    FROM visits v
    LEFT JOIN hospitals h ON h.id = v.hospital_id
    LEFT JOIN doctors d ON d.id = v.doctor_id
    WHERE v.deleted_at IS NULL AND ${where}`;
}

/**
 * Rebuilds the FTS5 row for one visit from its current data: OP number, hospital, doctor,
 * department, reason, diagnosis, notes, tags and every document's OCR text.
 * Call inside the same transaction as the write that changed the visit.
 */
export async function reindexVisit(db: Runner, visitId: string): Promise<void> {
  await db.run(sql`DELETE FROM search_index WHERE visit_id = ${visitId}`);
  await db.run(
    sql`INSERT INTO search_index (visit_id, content) ${contentSelect(sql`v.id = ${visitId}`)}`,
  );
}

/** Rebuilds the whole index (bulk import, repair). */
export async function reindexAllVisits(db: Runner): Promise<void> {
  await db.run(sql`DELETE FROM search_index`);
  await db.run(sql`INSERT INTO search_index (visit_id, content) ${contentSelect(sql`1 = 1`)}`);
}

/** Reindex every visit that references a hospital (after rename/merge). */
export async function reindexVisitsForHospital(db: Runner, hospitalId: string): Promise<void> {
  const rows = await db.all<{ id: string }>(
    sql`SELECT id FROM visits WHERE hospital_id = ${hospitalId}`,
  );
  for (const r of rows) await reindexVisit(db, r.id);
}

/** Reindex every visit that references a doctor (after rename/merge). */
export async function reindexVisitsForDoctor(db: Runner, doctorId: string): Promise<void> {
  const rows = await db.all<{ id: string }>(
    sql`SELECT id FROM visits WHERE doctor_id = ${doctorId}`,
  );
  for (const r of rows) await reindexVisit(db, r.id);
}

export async function removeFromIndex(db: Runner, visitId: string): Promise<void> {
  await db.run(sql`DELETE FROM search_index WHERE visit_id = ${visitId}`);
}
