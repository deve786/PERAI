import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { getDb, type Db } from './client';

const DbContext = createContext<Db | null>(null);
const ReloadContext = createContext<(() => Promise<void>) | null>(null);

/** Opens + migrates the encrypted DB before rendering children. */
export function DbProvider({ children }: { children: ReactNode }) {
  const [db, setDb] = useState<Db | null>(null);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    getDb().then(setDb, setError);
  }, []);

  /** Re-opens the database after a restore replaced the file. */
  const reload = async () => {
    setDb(null);
    try {
      setDb(await getDb());
    } catch (e) {
      setError(e instanceof Error ? e : new Error(String(e)));
    }
  };

  if (error) {
    return (
      <View className="flex-1 items-center justify-center bg-white p-6 dark:bg-neutral-950">
        <Text className="text-lg font-semibold text-red-600">Could not open your data</Text>
        <Text className="mt-2 text-center text-base text-neutral-600 dark:text-neutral-300">
          {error.message}
        </Text>
      </View>
    );
  }
  if (!db) {
    return (
      <View className="flex-1 items-center justify-center bg-white dark:bg-neutral-950">
        <ActivityIndicator size="large" color="#0F9D8A" />
      </View>
    );
  }
  return (
    <ReloadContext.Provider value={reload}>
      <DbContext.Provider value={db}>{children}</DbContext.Provider>
    </ReloadContext.Provider>
  );
}

export function useDb(): Db {
  const db = useContext(DbContext);
  if (!db) throw new Error('useDb must be used inside <DbProvider>');
  return db;
}

export function useDbReload(): () => Promise<void> {
  const reload = useContext(ReloadContext);
  if (!reload) throw new Error('useDbReload must be used inside <DbProvider>');
  return reload;
}
