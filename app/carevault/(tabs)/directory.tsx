import { FlashList } from '@shopify/flash-list';
import { useRouter } from 'expo-router';
import { Building2, Plus, Search, Stethoscope } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EmptyState, Input, SegmentedControl, useThemeColors } from '@cv/components/ui';
import { useDbQuery } from '@cv/db/useDbQuery';
import { DoctorCard } from '@cv/features/doctors/components/DoctorCard';
import { DoctorFormSheet } from '@cv/features/doctors/components/DoctorFormSheet';
import { listDoctors } from '@cv/features/doctors/queries';
import { HospitalCard } from '@cv/features/hospitals/components/HospitalCard';
import { HospitalFormSheet } from '@cv/features/hospitals/components/HospitalFormSheet';
import { listHospitals } from '@cv/features/hospitals/queries';
import { useAppStore } from '@cv/store/app';
import { strings } from '@cv/lib/strings';

type Tab = 'hospitals' | 'doctors';

export default function DirectoryScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const profileId = useAppStore((s) => s.currentProfileId);
  const [tab, setTab] = useState<Tab>('hospitals');
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);

  const hospitals = useDbQuery(
    (db) => listHospitals(db, { profileId, search }),
    [profileId, search],
  );
  const doctors = useDbQuery((db) => listDoctors(db, { profileId, search }), [profileId, search]);

  return (
    <View className="flex-1 bg-white dark:bg-neutral-950" style={{ paddingTop: insets.top }}>
      <View className="gap-3 px-4 pb-3 pt-4">
        <Text
          accessibilityRole="header"
          className="text-2xl font-bold text-neutral-900 dark:text-neutral-50"
        >
          {strings.directory.title}
        </Text>
        <SegmentedControl
          value={tab}
          onChange={setTab}
          options={[
            { value: 'hospitals', label: strings.directory.hospitals },
            { value: 'doctors', label: strings.directory.doctors },
          ]}
        />
        <Input
          accessibilityLabel={strings.common.search}
          placeholder={strings.directory.searchPlaceholder}
          value={search}
          onChangeText={setSearch}
          prefix={<Search size={20} color={colors.muted} style={{ marginRight: 8 }} />}
          returnKeyType="search"
        />
      </View>

      {tab === 'hospitals' ? (
        <FlashList
          data={hospitals.data ?? []}
          keyExtractor={(h) => h.id}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 100 }}
          ItemSeparatorComponent={() => <View className="h-3" />}
          renderItem={({ item }) => (
            <HospitalCard hospital={item} onPress={() => router.push(`/carevault/hospital/${item.id}`)} />
          )}
          ListEmptyComponent={
            hospitals.loading ? null : (
              <EmptyState
                icon={Building2}
                title={strings.directory.noHospitalsTitle}
                body={strings.directory.noHospitalsBody}
                actionLabel={strings.directory.addHospital}
                onAction={() => setAdding(true)}
              />
            )
          }
        />
      ) : (
        <FlashList
          data={doctors.data ?? []}
          keyExtractor={(d) => d.id}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 100 }}
          ItemSeparatorComponent={() => <View className="h-3" />}
          renderItem={({ item }) => (
            <DoctorCard doctor={item} onPress={() => router.push(`/carevault/doctor/${item.id}`)} />
          )}
          ListEmptyComponent={
            doctors.loading ? null : (
              <EmptyState
                icon={Stethoscope}
                title={strings.directory.noDoctorsTitle}
                body={strings.directory.noDoctorsBody}
                actionLabel={strings.directory.addDoctor}
                onAction={() => setAdding(true)}
              />
            )
          }
        />
      )}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          tab === 'hospitals' ? strings.directory.addHospital : strings.directory.addDoctor
        }
        onPress={() => setAdding(true)}
        className="absolute bottom-6 right-5 h-14 w-14 items-center justify-center rounded-full bg-accent shadow-lg"
      >
        <Plus size={28} color="#FFFFFF" />
      </Pressable>

      <HospitalFormSheet visible={adding && tab === 'hospitals'} onClose={() => setAdding(false)} />
      <DoctorFormSheet visible={adding && tab === 'doctors'} onClose={() => setAdding(false)} />
    </View>
  );
}
