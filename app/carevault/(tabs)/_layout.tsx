import { Stack, usePathname, useRouter } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Chip } from '@/components/Chip';
import { TopBar } from '@/expense/ui';
import { useTheme } from '@/ThemeContext';

const SECTIONS = [
  { label: 'Visits', path: '/carevault', match: (p: string) => p === '/carevault' || p === '/carevault/' },
  { label: 'Medicines', path: '/carevault/medicines', match: (p: string) => p.endsWith('/medicines') },
  { label: 'Doctors', path: '/carevault/directory', match: (p: string) => p.endsWith('/directory') },
  { label: 'Settings', path: '/carevault/settings', match: (p: string) => p.endsWith('/settings') },
] as const;

/**
 * One header for the whole health section, in PERAI's own style: a back arrow to
 * wherever you came from, and the four places inside it as chips. It replaces the
 * bottom tab bar CareVault used to carry, so there is only ever PERAI's navigation.
 */
function HealthHeader() {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();

  return (
    <View style={{ paddingTop: insets.top, backgroundColor: colors.paper }}>
      <TopBar
        title="Health"
        subtitle="Visits, medicines and records"
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chips}
        style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.rule }}
      >
        {SECTIONS.map((s) => (
          <Chip
            key={s.label}
            label={s.label}
            selected={s.match(pathname)}
            onPress={() => {
              if (!s.match(pathname)) router.replace(s.path as never);
            }}
          />
        ))}
      </ScrollView>
    </View>
  );
}

export default function HealthSectionLayout() {
  const { colors } = useTheme();
  return (
    <Stack
      screenOptions={{
        header: () => <HealthHeader />,
        animation: 'none',
        contentStyle: { backgroundColor: colors.paper },
      }}
    />
  );
}

const styles = StyleSheet.create({
  chips: { gap: 8, paddingHorizontal: 14, paddingVertical: 10 },
});
