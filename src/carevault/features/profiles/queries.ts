import { and, asc, eq, isNull } from 'drizzle-orm';

import type { Db } from '@cv/db/client';
import { profiles, type Profile } from '@cv/db/schema';
import { newId, nowIso } from '@cv/lib/ids';

import type { ProfileFormOutput } from './schema';

export type ProfileInput = ProfileFormOutput & { isDefault?: boolean };

export async function listProfiles(db: Db): Promise<Profile[]> {
  return db
    .select()
    .from(profiles)
    .where(isNull(profiles.deletedAt))
    .orderBy(asc(profiles.createdAt));
}

export async function getDefaultProfile(db: Db): Promise<Profile | undefined> {
  const rows = await listProfiles(db);
  return rows.find((p) => p.isDefault) ?? rows[0];
}

export async function createProfile(db: Db, input: ProfileInput): Promise<string> {
  const id = newId();
  const now = nowIso();
  await db.transaction(async (tx) => {
    if (input.isDefault) {
      await tx.update(profiles).set({ isDefault: false, updatedAt: now });
    }
    await tx.insert(profiles).values({
      id,
      createdAt: now,
      updatedAt: now,
      name: input.name,
      relation: input.relation,
      dob: input.dob ?? null,
      bloodGroup: input.bloodGroup ?? null,
      allergies: input.allergies ?? null,
      chronicConditions: input.chronicConditions ?? null,
      color: input.color,
      isDefault: input.isDefault ?? false,
    });
  });
  return id;
}

export async function updateProfile(db: Db, id: string, input: ProfileFormOutput): Promise<void> {
  await db
    .update(profiles)
    .set({
      name: input.name,
      relation: input.relation,
      dob: input.dob ?? null,
      bloodGroup: input.bloodGroup ?? null,
      allergies: input.allergies ?? null,
      chronicConditions: input.chronicConditions ?? null,
      color: input.color,
      updatedAt: nowIso(),
    })
    .where(eq(profiles.id, id));
}

/** Soft-deletes a non-default profile. The default ("self") profile cannot be removed. */
export async function deleteProfile(db: Db, id: string): Promise<boolean> {
  const row = await db
    .select()
    .from(profiles)
    .where(and(eq(profiles.id, id), isNull(profiles.deletedAt)))
    .get();
  if (!row || row.isDefault) return false;
  const now = nowIso();
  await db.update(profiles).set({ deletedAt: now, updatedAt: now }).where(eq(profiles.id, id));
  return true;
}
