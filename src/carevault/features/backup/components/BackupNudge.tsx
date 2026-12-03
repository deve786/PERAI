import { useRouter } from 'expo-router';
import { ShieldAlert } from 'lucide-react-native';
import { View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { Button, Card, useThemeColors } from '@cv/components/ui';
import { useDbQuery } from '@cv/db/useDbQuery';
import { count, isNull } from 'drizzle-orm';
import { visits } from '@cv/db/schema';

import { getLastBackupAt, daysSinceBackup, shouldNudgeBackup } from '../service';

/** Home-screen reminder when there is data but no backup in the last 30 days. */
export function BackupNudge() {
  const router = useRouter();
  const colors = useThemeColors();
  const state = useDbQuery(async (db) => {
    const [last, row] = await Promise.all([
      getLastBackupAt(db),
      db.select({ n: count() }).from(visits).where(isNull(visits.deletedAt)).get(),
    ]);
    return { last, visits: row?.n ?? 0 };
  }, []);

  if (!state.data || !shouldNudgeBackup(state.data.last, state.data.visits)) return null;
  const days = daysSinceBackup(state.data.last);

  return (
    <Card className="gap-2 border-amber-400 bg-amber-50 dark:border-amber-700 dark:bg-amber-950">
      <View className="flex-row items-center gap-2">
        <ShieldAlert size={20} color={colors.dark ? '#FBBF24' : '#B45309'} />
        <Text className="flex-1 text-base font-semibold text-neutral-900 dark:text-neutral-50">
          {days === null ? 'Back up your health records' : `Last backup was ${days} days ago`}
        </Text>
      </View>
      <Text className="text-sm text-neutral-700 dark:text-neutral-300">
        Your data lives only on this phone. A backup protects it if the phone is lost or reset.
      </Text>
      <Button title="Back up now" onPress={() => router.push('/carevault/backup')} />
    </Card>
  );
}
