import { ChevronDown } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { PickerSheet, useThemeColors } from '@cv/components/ui';
import type { Profile } from '@cv/db/schema';
import { useAppStore } from '@cv/store/app';

import { useCurrentProfile, useProfiles } from '../hooks';

export function ProfileAvatar({
  profile,
  size = 36,
}: {
  profile: Pick<Profile, 'name' | 'color'>;
  size?: number;
}) {
  return (
    <View
      className="items-center justify-center rounded-full"
      style={{ width: size, height: size, backgroundColor: profile.color }}
    >
      <Text className="font-semibold text-white" style={{ fontSize: size * 0.45 }}>
        {profile.name.trim().charAt(0).toUpperCase()}
      </Text>
    </View>
  );
}

/** Avatar chip in the home header; tap to switch between family profiles. */
export function ProfileSwitcher() {
  const colors = useThemeColors();
  const current = useCurrentProfile();
  const profiles = useProfiles();
  const setCurrent = useAppStore((s) => s.setCurrentProfileId);
  const [open, setOpen] = useState(false);
  if (!current) return null;

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Profile: ${current.name}. Tap to switch`}
        onPress={() => profiles.length > 1 && setOpen(true)}
        className="min-h-12 flex-row items-center gap-2 rounded-full border border-neutral-200 py-1 pl-1 pr-3 dark:border-neutral-800"
      >
        <ProfileAvatar profile={current} />
        <Text
          className="max-w-32 text-base font-medium text-neutral-900 dark:text-neutral-50"
          numberOfLines={1}
        >
          {current.name}
        </Text>
        {profiles.length > 1 ? <ChevronDown size={18} color={colors.muted} /> : null}
      </Pressable>
      <PickerSheet
        visible={open}
        onClose={() => setOpen(false)}
        title="Switch profile"
        options={profiles.map((p) => ({ id: p.id, label: p.name, sublabel: p.relation }))}
        onPick={(id) => {
          setCurrent(id);
          setOpen(false);
        }}
      />
    </>
  );
}
