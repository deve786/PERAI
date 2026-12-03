/** @jest-environment node */
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { STRIP_CHATS_SQL } from '../chats';

const dir = join(__dirname, '..', '..', '..', 'db', 'migrations');
const journal = JSON.parse(readFileSync(join(dir, 'meta', '_journal.json'), 'utf8')) as {
  entries: { tag: string }[];
};
const T = '2026-11-18T00:00:00.000Z';

function makeDb(path: string): DatabaseSync {
  const db = new DatabaseSync(path);
  for (const { tag } of journal.entries) {
    for (const s of readFileSync(join(dir, `${tag}.sql`), 'utf8').split('--> statement-breakpoint'))
      db.exec(s);
  }
  db.exec(`
    INSERT INTO profiles (id, created_at, updated_at, name, relation, color, is_default) VALUES ('p', '${T}', '${T}', 'A', 'self', '#000', 1);
    INSERT INTO visits (id, created_at, updated_at, profile_id, visit_date) VALUES ('v', '${T}', '${T}', 'p', '2026-11-18');
    INSERT INTO chat_threads (id, created_at, updated_at, profile_id, title) VALUES ('t', '${T}', '${T}', 'p', 'My sugar');
    INSERT INTO chat_messages (id, created_at, updated_at, thread_id, role, content, citations_json) VALUES ('m', '${T}', '${T}', 't', 'assistant', 'Your HbA1c… [[lab_value:l1]]', '[{"type":"lab_value","id":"l1","label":"Lab"}]');
    INSERT INTO vitals (id, created_at, updated_at, profile_id, type, value_1, value_2, unit, measured_at) VALUES ('bp', '${T}', '${T}', 'p', 'bp', 130, 85, 'mmHg', '${T}');
    INSERT INTO voice_notes (id, created_at, updated_at, visit_id, profile_id, file_path, duration_sec, transcript, transcript_status) VALUES ('vn', '${T}', '${T}', 'v', 'p', 'voice/vn.m4a', 95, 'Take Dolo after food', 'done');
    INSERT INTO symptom_entries (id, created_at, updated_at, profile_id, symptom, severity, logged_at, linked_visit_id) VALUES ('s', '${T}', '${T}', 'p', 'Cough', 3, '${T}', 'v');
    INSERT INTO visit_prep (id, created_at, updated_at, visit_id, questions_json, status) VALUES ('pr', '${T}', '${T}', 'v', '[{"text":"Can I stop?","asked":false,"answerNote":""}]', 'ready');
  `);
  return db;
}

describe('Phase 3 backup round trip', () => {
  it('restores chats, vitals, voice notes (with their file path), symptoms and prep', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'cv3-'));
    makeDb(join(tmp, 'a.db')).close();
    copyFileSync(join(tmp, 'a.db'), join(tmp, 'restored.db'));
    const r = new DatabaseSync(join(tmp, 'restored.db'));
    expect(r.prepare('SELECT title FROM chat_threads').get()).toEqual({ title: 'My sugar' });
    expect(r.prepare('SELECT citations_json FROM chat_messages').get()).toEqual({
      citations_json: '[{"type":"lab_value","id":"l1","label":"Lab"}]',
    });
    expect(r.prepare('SELECT value_1, value_2 FROM vitals').get()).toEqual({
      value_1: 130,
      value_2: 85,
    });
    expect(r.prepare('SELECT file_path, transcript FROM voice_notes').get()).toEqual({
      file_path: 'voice/vn.m4a',
      transcript: 'Take Dolo after food',
    });
    expect(r.prepare('SELECT symptom FROM symptom_entries').get()).toEqual({ symptom: 'Cough' });
    expect(r.prepare('SELECT status FROM visit_prep').get()).toEqual({ status: 'ready' });
    r.close();
    rmSync(tmp, { recursive: true, force: true });
  });

  it('can leave the assistant chats out of the copy, keeping everything else', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'cv3-'));
    makeDb(join(tmp, 'a.db')).close();
    copyFileSync(join(tmp, 'a.db'), join(tmp, 'copy.db'));
    const c = new DatabaseSync(join(tmp, 'copy.db'));
    c.exec(STRIP_CHATS_SQL);
    expect(c.prepare('SELECT count(*) AS n FROM chat_threads').get()).toEqual({ n: 0 });
    expect(c.prepare('SELECT count(*) AS n FROM chat_messages').get()).toEqual({ n: 0 });
    expect(c.prepare('SELECT count(*) AS n FROM vitals').get()).toEqual({ n: 1 });
    c.close();
    const original = new DatabaseSync(join(tmp, 'a.db'));
    expect(original.prepare('SELECT count(*) AS n FROM chat_threads').get()).toEqual({ n: 1 });
    original.close();
    rmSync(tmp, { recursive: true, force: true });
  });
});
