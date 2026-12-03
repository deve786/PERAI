import { asc, isNull } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';

import { useDb } from '@cv/db/DbProvider';
import { profiles, type Profile } from '@cv/db/schema';
import { useAppStore } from '@cv/store/app';

export function useProfiles(): Profile[] {
  const db = useDb();
  const { data } = useLiveQuery(
    db.select().from(profiles).where(isNull(profiles.deletedAt)).orderBy(asc(profiles.createdAt)),
  );
  return data ?? [];
}

/** The profile currently selected in the header switcher (falls back to the default one). */
export function useCurrentProfile(): Profile | undefined {
  const all = useProfiles();
  const id = useAppStore((s) => s.currentProfileId);
  return all.find((p) => p.id === id) ?? all.find((p) => p.isDefault) ?? all[0];
}
