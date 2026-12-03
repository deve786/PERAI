import { and, count, inArray, isNull } from 'drizzle-orm';

import { aiJobs } from '@cv/db/schema';
import { useDbQuery } from '@cv/db/useDbQuery';

/** True while there are queued or running jobs. */
export function useAiJobsPending(): boolean {
  const q = useDbQuery(async (db) => {
    const r = await db
      .select({ n: count() })
      .from(aiJobs)
      .where(and(isNull(aiJobs.deletedAt), inArray(aiJobs.status, ['pending', 'processing'])))
      .get();
    return (r?.n ?? 0) > 0;
  }, []);
  return q.data ?? false;
}
