import { useRouter, type Href } from 'expo-router';
import {
  Activity,
  FileHeart,
  FlaskConical,
  LayoutDashboard,
  Mic,
  Stethoscope,
  type LucideIcon,
} from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

interface Action {
  label: string;
  icon: LucideIcon;
  href: Href;
}

const ACTIONS: Action[] = [
  { label: 'Dashboard', icon: LayoutDashboard, href: '/carevault/dashboard' },
  { label: 'Log vitals', icon: Activity, href: '/carevault/vitals' },
  { label: 'Lab trends', icon: FlaskConical, href: '/carevault/labs' },
  { label: 'Doctor summary', icon: FileHeart, href: '/carevault/summary' },
  { label: 'Log a symptom', icon: Stethoscope, href: '/carevault/symptoms' },
  { label: 'Record advice', icon: Mic, href: '/carevault/voice/new' },
];

/** Large, labelled shortcuts on Home (≥ 48dp, text + icon). */
export function QuickActions() {
  const router = useRouter();
  return (
    <View className="flex-row flex-wrap gap-2">
      {ACTIONS.map((a) => (
        <Pressable
          key={a.label}
          accessibilityRole="button"
          accessibilityLabel={a.label}
          onPress={() => router.push(a.href)}
          style={{ width: '31.5%' }}
          className="min-h-20 items-center justify-center gap-1 rounded-card border border-neutral-200 bg-white px-1 py-2 active:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900"
        >
          <a.icon size={24} color="#0F9D8A" />
          <Text className="text-center text-sm font-medium text-neutral-800 dark:text-neutral-100">
            {a.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
