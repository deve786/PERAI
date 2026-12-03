/** @jest-environment node */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { buildFtsQuery, HIT_END, HIT_START, splitHighlights } from '../query';

describe('buildFtsQuery', () => {
  it('quotes each word as a prefix term', () => {
    expect(buildFtsQuery('ottap fever')).toBe('"ottap"* "fever"*');
    expect(buildFtsQuery('KH-77102')).toBe('"KH-77102"*');
  });
  it('strips FTS operators and quotes so input can never break the query', () => {
    expect(buildFtsQuery('"hello" OR (world)*')).toBe('"hello"* "OR"* "world"*');
    expect(buildFtsQuery('a:b ^c')).toBe('"ab"* "c"*');
  });
  it('returns null for empty or punctuation-only input', () => {
    expect(buildFtsQuery('')).toBeNull();
    expect(buildFtsQuery('  *  ')).toBeNull();
    expect(buildFtsQuery('- ()')).toBeNull();
  });
});

describe('splitHighlights', () => {
  it('splits matches from plain text', () => {
    const snip = `taluk ${HIT_START}Ottapalam${HIT_END} fever`;
    expect(splitHighlights(snip)).toEqual([
      { text: 'taluk ', hit: false },
      { text: 'Ottapalam', hit: true },
      { text: ' fever', hit: false },
    ]);
  });
  it('handles text with no matches and unterminated markers', () => {
    expect(splitHighlights('plain')).toEqual([{ text: 'plain', hit: false }]);
    expect(splitHighlights(`x ${HIT_START}open`)).toEqual([
      { text: 'x ', hit: false },
      { text: 'open', hit: true },
    ]);
  });
});

describe('FTS5 index performance', () => {
  const dir = join(__dirname, '..', '..', '..', 'db', 'migrations');
  const journal = JSON.parse(readFileSync(join(dir, 'meta', '_journal.json'), 'utf8')) as {
    entries: { tag: string }[];
  };

  function seeded(n: number): DatabaseSync {
    const db = new DatabaseSync(':memory:');
    for (const { tag } of journal.entries) {
      for (const stmt of readFileSync(join(dir, `${tag}.sql`), 'utf8').split(
        '--> statement-breakpoint',
      )) {
        db.exec(stmt);
      }
    }
    const hospitals = [
      'Taluk Hospital Ottapalam',
      'Kerala Institute of Medical Sciences',
      'Sree Skin Clinic',
    ];
    const doctors = ['Dr Anitha Menon', 'Dr Rajesh Nair', 'Dr Fathima Basheer', 'Dr Suresh Kumar'];
    const issues = ['viral fever', 'knee pain', 'skin rash', 'migraine headache', 'sore throat'];
    const insert = db.prepare('INSERT INTO search_index (visit_id, content) VALUES (?, ?)');
    db.exec('BEGIN');
    for (let i = 0; i < n; i++) {
      const ocr = `PRESCRIPTION tab paracetamol 500mg twice daily after food review after ${i % 14} days ref ${i}`;
      insert.run(
        `v${i}`,
        `OP-${10000 + i} ${hospitals[i % 3]} ${doctors[i % 4]} General ${issues[i % 5]} notes ${ocr}`,
      );
    }
    db.exec('COMMIT');
    return db;
  }

  it('answers prefix and exact-id queries over 1,000 visits in under 300 ms', () => {
    const db = seeded(1000);
    const query = db.prepare(
      'SELECT visit_id FROM search_index WHERE search_index MATCH ? ORDER BY rank LIMIT 200',
    );
    for (const q of ['"ottap"*', '"OP-10500"*', '"rajesh"* "knee"*', '"paracetam"*']) {
      const t = performance.now();
      const rows = query.all(q);
      const ms = performance.now() - t;
      expect(rows.length).toBeGreaterThan(0);
      expect(ms).toBeLessThan(300);
    }
  });

  it('finds a visit by its exact OP number', () => {
    const db = seeded(1000);
    const rows = db
      .prepare('SELECT visit_id FROM search_index WHERE search_index MATCH ?')
      .all('"OP-10777"*') as { visit_id: string }[];
    expect(rows.map((r) => r.visit_id)).toContain('v777');
  });
});
