import { Phone } from 'lucide-react-native';
import { Linking, Pressable, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';
import { and, eq, isNull } from 'drizzle-orm';

import { medicines, profiles } from '@cv/db/schema';
import { useDbQuery } from '@cv/db/useDbQuery';

import { EMERGENCY_BODY, EMERGENCY_TITLE } from '../emergency';

/** Shown instantly (offline too) when a message looks like an emergency. Never sent to the AI. */
export function EmergencyCard({ profileId }: { profileId: string }) {
  const info = useDbQuery(
    async (db) => {
      const p = await db.select().from(profiles).where(eq(profiles.id, profileId)).get();
      const meds = await db
        .select({ name: medicines.name, strength: medicines.strength })
        .from(medicines)
        .where(
          and(
            eq(medicines.profileId, profileId),
            eq(medicines.status, 'active'),
            isNull(medicines.deletedAt),
          ),
        );
      return { p, meds };
    },
    [profileId],
  );
  const p = info.data?.p;
  return (
    <View
      accessibilityRole="alert"
      className="gap-3 rounded-card border-2 border-red-600 bg-red-50 p-4 dark:bg-red-950"
    >
      <Text className="text-xl font-bold text-red-700 dark:text-red-300">{EMERGENCY_TITLE}</Text>
      <Text className="text-lg text-red-800 dark:text-red-200">{EMERGENCY_BODY}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Call 108 ambulance"
        onPress={() => void Linking.openURL('tel:108')}
        className="min-h-14 flex-row items-center justify-center gap-2 rounded-full bg-red-600 active:bg-red-700"
      >
        <Phone size={24} color="#FFFFFF" />
        <Text className="text-xl font-bold text-white">Call 108</Text>
      </Pressable>
      {p ? (
        <View className="gap-1">
          <Text className="text-base font-semibold text-neutral-900 dark:text-neutral-50">
            Show this to the ambulance or hospital staff:
          </Text>
          <Text className="text-base text-neutral-800 dark:text-neutral-200">
            Blood group: {p.bloodGroup ?? 'not recorded'}
          </Text>
          <Text className="text-base text-neutral-800 dark:text-neutral-200">
            Allergies: {p.allergies || 'none recorded'}
          </Text>
          {p.chronicConditions ? (
            <Text className="text-base text-neutral-800 dark:text-neutral-200">
              Conditions: {p.chronicConditions}
            </Text>
          ) : null}
          <Text className="text-base text-neutral-800 dark:text-neutral-200">
            Current medicines:{' '}
            {(info.data?.meds ?? [])
              .map((m) => [m.name, m.strength].filter(Boolean).join(' '))
              .join(', ') || 'none recorded'}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
