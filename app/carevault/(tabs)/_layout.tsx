import { Tabs } from 'expo-router';
import { Building2, House, Pill, Settings, Sparkles } from 'lucide-react-native';

import { StyleSheet } from 'react-native';

import { useTheme } from '@/ThemeContext';
import { FONTS } from '@/theme';

export default function TabsLayout() {
  const { colors: peraiColors } = useTheme();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: peraiColors.moss,
        tabBarInactiveTintColor: peraiColors.graphite,
        tabBarStyle: {
          backgroundColor: peraiColors.surface,
          borderTopColor: peraiColors.rule,
          borderTopWidth: StyleSheet.hairlineWidth,
          height: 76,
          paddingTop: 8,
        },
        tabBarLabelStyle: { fontFamily: FONTS.sansSemi, fontSize: 11, marginTop: 2 },
        sceneStyle: { backgroundColor: peraiColors.paper },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: 'Home', tabBarIcon: ({ color }) => <House size={24} color={color} /> }}
      />
      <Tabs.Screen
        name="medicines"
        options={{
          title: 'Medicines',
          tabBarIcon: ({ color }) => <Pill size={24} color={color} />,
        }}
      />
      <Tabs.Screen
        name="ask"
        options={{
          title: 'Ask',
          tabBarIcon: ({ color }) => <Sparkles size={24} color={color} />,
        }}
      />
      <Tabs.Screen
        name="directory"
        options={{
          title: 'Directory',
          tabBarIcon: ({ color }) => <Building2 size={24} color={color} />,
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Settings',
          tabBarIcon: ({ color }) => <Settings size={24} color={color} />,
        }}
      />
    </Tabs>
  );
}
