import { addDatabaseChangeListener } from 'expo-sqlite';
import { useEffect, useRef, useState } from 'react';

import { useAppStore } from '@cv/store/app';

import type { Db } from './client';
import { useDb } from './DbProvider';

export interface QueryResult<T> {
  data: T | undefined;
  loading: boolean;
  refresh: () => void;
}

/**
 * Runs an async query against the encrypted DB and re-runs it whenever any table changes
 * (expo-sqlite change listener, debounced), after restore/clear, or when `deps` change.
 * Use for aggregate/joined reads that Drizzle's `useLiveQuery` can't express.
 */
export function useDbQuery<T>(
  fn: (db: Db) => Promise<T>,
  deps: readonly unknown[],
): QueryResult<T> {
  const db = useDb();
  const dataVersion = useAppStore((s) => s.dataVersion);
  const [data, setData] = useState<T>();
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const fnRef = useRef(fn);

  useEffect(() => {
    fnRef.current = fn;
  });

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const sub = addDatabaseChangeListener(() => {
      clearTimeout(timer);
      timer = setTimeout(() => setTick((t) => t + 1), 80);
    });
    return () => {
      clearTimeout(timer);
      sub.remove();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    fnRef
      .current(db)
      .then((result) => {
        if (!cancelled) {
          setData(result);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, dataVersion, tick, ...deps]);

  return { data, loading, refresh: () => setTick((t) => t + 1) };
}
