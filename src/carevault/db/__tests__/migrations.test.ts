/** @jest-environment node */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const dir = join(__dirname, '..', 'migrations');
const journal = JSON.parse(readFileSync(join(dir, 'meta', '_journal.json'), 'utf8')) as {
  entries: { tag: string }[];
};

function migratedDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON;');
  for (const { tag } of journal.entries) {
    const sqlText = readFileSync(join(dir, `${tag}.sql`), 'utf8');
    for (const stmt of sqlText.split('--> statement-breakpoint')) db.exec(stmt);
  }
  return db;
}

const NOW = '2026-11-17T00:00:00.000Z';

describe('migrations', () => {
  it('creates every table and the required indexes', () => {
    const db = migratedDb();
    const names = (type: string) =>
      (
        db.prepare('SELECT name FROM sqlite_master WHERE type = ?').all(type) as { name: string }[]
      ).map((r) => r.name);

    expect(names('table')).toEqual(
      expect.arrayContaining([
        'profiles',
        'hospitals',
        'doctors',
        'visits',
        'documents',
        'expenses',
        'tags',
        'visit_tags',
        'settings',
        'search_index',
      ]),
    );
    expect(names('index')).toEqual(
      expect.arrayContaining([
        'visits_profile_date_idx',
        'visits_op_number_idx',
        'documents_visit_idx',
        'expenses_profile_paid_idx',
      ]),
    );
  });

  it('enforces foreign keys', () => {
    const db = migratedDb();
    expect(() =>
      db
        .prepare(
          `INSERT INTO visits (id, created_at, updated_at, profile_id, visit_date)
           VALUES ('v1', ?, ?, 'missing-profile', '2026-11-17')`,
        )
        .run(NOW, NOW),
    ).toThrow();
  });

  it('supports prefix full-text search over the FTS5 index', () => {
    const db = migratedDb();
    const insert = db.prepare('INSERT INTO search_index (visit_id, content) VALUES (?, ?)');
    insert.run('a', 'OP-48213 Taluk Hospital Ottapalam Dr. Anitha Menon viral fever');
    insert.run('b', 'KH-77102 Kerala Institute Dr. Rajesh Nair knee pain');

    const hit = (q: string) =>
      (
        db.prepare('SELECT visit_id FROM search_index WHERE search_index MATCH ?').all(q) as {
          visit_id: string;
        }[]
      ).map((r) => r.visit_id);

    expect(hit('ottap*')).toEqual(['a']);
    expect(hit('rajesh')).toEqual(['b']);
    expect(hit('"KH-77102"')).toEqual(['b']);
  });
});

describe('phase 2 migration', () => {
  it('creates the medicine, dose, lab and AI tables and the visit columns', () => {
    const db = migratedDb();
    const tables = (
      db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]
    ).map((r) => r.name);
    expect(tables).toEqual(
      expect.arrayContaining(['ai_jobs', 'ai_extractions', 'medicines', 'dose_logs', 'lab_values']),
    );
    const cols = (db.prepare('PRAGMA table_info(visits)').all() as { name: string }[]).map(
      (c) => c.name,
    );
    expect(cols).toEqual(expect.arrayContaining(['follow_up_source', 'ai_summary']));
  });

  it('allows only one dose log per medicine and scheduled time', () => {
    const db = migratedDb();
    const NOW = '2026-11-17T00:00:00.000Z';
    db.prepare(
      "INSERT INTO profiles (id, created_at, updated_at, name, relation, color, is_default) VALUES ('p', ?, ?, 'A', 'self', '#000', 1)",
    ).run(NOW, NOW);
    db.prepare(
      "INSERT INTO medicines (id, created_at, updated_at, profile_id, name) VALUES ('m', ?, ?, 'p', 'Dolo 650')",
    ).run(NOW, NOW);
    const ins = () =>
      db
        .prepare(
          "INSERT INTO dose_logs (id, created_at, updated_at, medicine_id, profile_id, scheduled_at) VALUES (?, ?, ?, 'm', 'p', '2026-11-18T08:00:00.000Z')",
        )
        .run(Math.random().toString(), NOW, NOW);
    ins();
    expect(ins).toThrow(/UNIQUE/);
  });
});

describe('phase 3 migration', () => {
  it('creates chat, vitals, voice note, symptom, prep and summary tables', () => {
    const db = migratedDb();
    const tables = (
      db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]
    ).map((r) => r.name);
    expect(tables).toEqual(
      expect.arrayContaining([
        'chat_threads',
        'chat_messages',
        'vitals',
        'voice_notes',
        'symptom_entries',
        'visit_prep',
        'doctor_summaries',
      ]),
    );
  });

  it('allows one prep per visit', () => {
    const db = migratedDb();
    const NOW = '2026-11-18T00:00:00.000Z';
    db.exec(`INSERT INTO profiles (id, created_at, updated_at, name, relation, color, is_default) VALUES ('p', '${NOW}', '${NOW}', 'A', 'self', '#000', 1);
      INSERT INTO visits (id, created_at, updated_at, profile_id, visit_date) VALUES ('v', '${NOW}', '${NOW}', 'p', '2026-11-18');
      INSERT INTO visit_prep (id, created_at, updated_at, visit_id) VALUES ('a', '${NOW}', '${NOW}', 'v');`);
    expect(() =>
      db.exec(
        `INSERT INTO visit_prep (id, created_at, updated_at, visit_id) VALUES ('b', '${NOW}', '${NOW}', 'v');`,
      ),
    ).toThrow(/UNIQUE/);
  });
});
