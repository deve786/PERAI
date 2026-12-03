/**
 * Test-only: an in-memory SQLite database (node:sqlite) with every migration applied, wrapped in
 * Drizzle's sqlite-proxy driver so app queries run unchanged. Use with `@jest-environment node`.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

import { drizzle } from 'drizzle-orm/sqlite-proxy';

import type { Db } from '@cv/db/client';
import * as schema from '@cv/db/schema';

const dir = join(__dirname, '..', 'db', 'migrations');

export function memoryDb(): { db: Db; raw: DatabaseSync } {
  const raw = new DatabaseSync(':memory:');
  const journal = JSON.parse(readFileSync(join(dir, 'meta', '_journal.json'), 'utf8')) as {
    entries: { tag: string }[];
  };
  for (const { tag } of journal.entries) {
    for (const stmt of readFileSync(join(dir, `${tag}.sql`), 'utf8').split(
      '--> statement-breakpoint',
    ))
      raw.exec(stmt);
  }
  const proxy = drizzle(
    async (query, params, method) => {
      const stmt = raw.prepare(query);
      const args = params as SQLInputValue[];
      if (method === 'run') {
        stmt.run(...args);
        return { rows: [] };
      }
      // Drizzle's query builder expects array rows; raw `db.all(sql\`SELECT …\`)` calls in app code
      // expect objects (as the expo-sqlite driver returns). Builder SQL always starts with 'select "'.
      const builder =
        /^\s*(select|with)\s+"/i.test(query) || /^\s*select\s+(distinct\s+)?"/i.test(query);
      if (!builder)
        return {
          rows:
            method === 'get'
              ? (stmt.get(...args) as unknown as unknown[])
              : (stmt.all(...args) as unknown as unknown[][]),
        };
      stmt.setReturnArrays(true);
      if (method === 'get') return { rows: stmt.get(...args) as unknown as unknown[] };
      return { rows: stmt.all(...args) as unknown as unknown[][] };
    },
    { schema },
  );
  return { db: proxy as unknown as Db, raw };
}
