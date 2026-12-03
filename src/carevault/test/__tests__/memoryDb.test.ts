/** @jest-environment node */
import { and, eq } from 'drizzle-orm';

import { medicines, visits } from '@cv/db/schema';

import { memoryDb } from '../memoryDb';
import { IDS, seed } from '../seed';

describe('test harness', () => {
  it('runs drizzle queries (incl. joins and get) on the seeded data', async () => {
    const { db, raw } = memoryDb();
    seed(raw);
    const v = await db.select().from(visits).where(eq(visits.id, IDS.v2)).get();
    expect(v?.opNumber).toBe('KH-77102');
    const active = await db
      .select()
      .from(medicines)
      .where(and(eq(medicines.profileId, IDS.me), eq(medicines.status, 'active')));
    expect(active.map((m) => m.name).sort()).toEqual(['Glycomet GP 1', 'Pan 40']);
    expect(active[0].isOngoing).toBe(true);
  });
});
