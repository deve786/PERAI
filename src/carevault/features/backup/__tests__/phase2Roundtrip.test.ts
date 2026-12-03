/** @jest-environment node */
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const dir = join(__dirname, '..', '..', '..', 'db', 'migrations');
const journal = JSON.parse(readFileSync(join(dir, 'meta', '_journal.json'), 'utf8')) as {
  entries: { tag: string }[];
};
const NOW = '2026-11-18T00:00:00.000Z';

/** A backup is a copy of the database file, so every table — including Phase 2's — must survive it. */
describe('backup round trip keeps medicines, dose history and lab values', () => {
  it('copies the database file and reads the same rows back', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'cv-'));
    const src = join(tmp, 'a.db');
    const db = new DatabaseSync(src);
    for (const { tag } of journal.entries) {
      for (const stmt of readFileSync(join(dir, `${tag}.sql`), 'utf8').split(
        '--> statement-breakpoint',
      ))
        db.exec(stmt);
    }
    db.exec(`
      INSERT INTO profiles (id, created_at, updated_at, name, relation, color, is_default) VALUES ('p', '${NOW}', '${NOW}', 'A', 'self', '#000', 1);
      INSERT INTO medicines (id, created_at, updated_at, profile_id, name, slots, stock_count) VALUES ('m', '${NOW}', '${NOW}', 'p', 'Dolo 650', '["morning","night"]', 9.5);
      INSERT INTO dose_logs (id, created_at, updated_at, medicine_id, profile_id, scheduled_at, slot, status) VALUES ('d1', '${NOW}', '${NOW}', 'm', 'p', '2026-11-18T08:00:00.000Z', 'morning', 'taken');
      INSERT INTO dose_logs (id, created_at, updated_at, medicine_id, profile_id, scheduled_at, slot, status) VALUES ('d2', '${NOW}', '${NOW}', 'm', 'p', '2026-11-18T21:00:00.000Z', 'night', 'missed');
      INSERT INTO lab_values (id, created_at, updated_at, profile_id, test_code, test_name_raw, value_numeric, unit, flag, tested_on) VALUES ('l', '${NOW}', '${NOW}', 'p', 'HBA1C', 'HbA1c', 7.2, '%', 'high', '2026-11-10');
    `);
    db.close();

    const copy = join(tmp, 'restored.db');
    copyFileSync(src, copy);
    const restored = new DatabaseSync(copy);
    expect(restored.prepare('SELECT stock_count, slots FROM medicines').get()).toEqual({
      stock_count: 9.5,
      slots: '["morning","night"]',
    });
    expect(restored.prepare('SELECT status FROM dose_logs ORDER BY scheduled_at').all()).toEqual([
      { status: 'taken' },
      { status: 'missed' },
    ]);
    expect(restored.prepare('SELECT test_code, value_numeric, flag FROM lab_values').get()).toEqual(
      { test_code: 'HBA1C', value_numeric: 7.2, flag: 'high' },
    );
    restored.close();
    rmSync(tmp, { recursive: true, force: true });
  });
});
