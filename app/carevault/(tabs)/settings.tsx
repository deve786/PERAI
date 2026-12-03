import { useTheme } from '@/ThemeContext';
import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { useRouter } from 'expo-router';
import {
  BatteryCharging,
  Bell,
  Cloud,
  FlaskConical,
  DatabaseBackup,
  Download,
  Fingerprint,
  KeyRound,
  Palette,
  Plus,
  Sparkles,
  ShieldOff,
  Timer,
  Users,
  Wallet,
} from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, Switch, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { PickerSheet, SegmentedControl } from '@cv/components/ui';
import { useDb } from '@cv/db/DbProvider';
import { useDbQuery } from '@cv/db/useDbQuery';
import { ProfileAvatar } from '@cv/features/profiles/components/ProfileSwitcher';
import { useProfiles } from '@cv/features/profiles/hooks';
import { rescheduleAllReminders } from '@cv/features/reminders/sync';
import { authenticateBiometric, biometricsAvailable } from '@cv/features/security/biometrics';
import { SettingsRow, SettingsSection } from '@cv/features/settings/components/SettingsRow';
import { getSetting, setSetting } from '@cv/features/settings/queries';
import {
  isThemePreference,
  THEME_LABEL,
  type ThemePreference,
} from '@cv/features/settings/theme';
import { confirmAsync } from '@cv/lib/confirm';
import { strings } from '@cv/lib/strings';
import { useAppStore } from '@cv/store/app';
import { toast } from '@cv/store/toast';

const AUTO_LOCK_OPTIONS = [
  { id: '0', label: 'Immediately' },
  { id: '30', label: '30 seconds' },
  { id: '60', label: '1 minute' },
  { id: '120', label: '2 minutes' },
  { id: '300', label: '5 minutes' },
];

const REMINDER_TIMES = ['17:00', '18:00', '19:00', '20:00', '21:00'];

function formatClock(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  const suffix = h >= 12 ? 'PM' : 'AM';
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${suffix}`;
}

export default function SettingsScreen() {
  const router = useRouter();
  const db = useDb();
  const profiles = useProfiles();

  const autoLock = useAppStore((s) => s.autoLockSeconds);
  const biometrics = useAppStore((s) => s.biometricsEnabled);
  const blockShots = useAppStore((s) => s.blockScreenshots);

  const reminderTime = useDbQuery((d) => getSetting(d, 'follow_up_reminder_time'), []);
  const { mode: themePref, setMode: setThemeMode } = useTheme();
  const pinOn = useDbQuery(async (d) => (await getSetting(d, 'pin_enabled')) !== 'false', []);

  const [lockOpen, setLockOpen] = useState(false);
  const [timeOpen, setTimeOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  
  const toggleBiometrics = async (on: boolean) => {
    if (on) {
      if (!(await biometricsAvailable())) {
        toast.error('Set up a fingerprint or face unlock in your phone settings first.');
        return;
      }
      if (!(await authenticateBiometric(strings.security.biometricConfirm))) {
        toast.error(strings.security.biometricFailed);
        return;
      }
    }
    await setSetting(db, 'biometrics_enabled', on ? 'true' : 'false');
    useAppStore.getState().setBiometricsEnabled(on);
  };

  const setScreenshotBlock = async (on: boolean) => {
    await setSetting(db, 'block_screenshots', on ? 'true' : 'false');
    useAppStore.getState().setBlockScreenshots(on);
  };

  const pickAutoLock = async (id: string) => {
    setLockOpen(false);
    await setSetting(db, 'auto_lock_seconds', id);
    useAppStore.getState().setAutoLockSeconds(Number(id));
  };

  const pickReminderTime = async (time: string) => {
    setTimeOpen(false);
    await setSetting(db, 'follow_up_reminder_time', time);
    reminderTime.refresh();
    await rescheduleAllReminders(db);
    toast.success('Reminders updated');
  };

  const askHealth = useDbQuery((d) => getSetting(d, 'ask_include_health'), []);
  const setAskHealth = async (on: boolean) => {
    await setSetting(db, 'ask_include_health', on ? 'true' : 'false');
    askHealth.refresh();
  };

  const pickTheme = (pref: ThemePreference) => setThemeMode(pref);

  const checkForUpdates = async () => {
    if (!Updates.isEnabled) {
      toast.info('Updates are only available in installed builds.');
      return;
    }
    setBusy(true);
    try {
      const check = await Updates.checkForUpdateAsync();
      if (!check.isAvailable) {
        toast.success('You have the latest version.');
        return;
      }
      await Updates.fetchUpdateAsync();
      if (
        await confirmAsync('Update ready', 'Restart the app to use the new version?', 'Restart')
      ) {
        await Updates.reloadAsync();
      }
    } catch {
      toast.error('Could not check for updates. Are you online?');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView
      className="flex-1 bg-neutral-50 dark:bg-neutral-950"
      contentContainerClassName="gap-5 px-4 pb-28"
      contentContainerStyle={{ paddingTop: 16 }}
    >
      <Text
        accessibilityRole="header"
        className="text-2xl font-bold text-neutral-900 dark:text-neutral-50"
      >
        Settings
      </Text>

      <SettingsSection title="Profiles">
        {profiles.map((p) => (
          <SettingsRow
            key={p.id}
            label={p.name}
            detail={p.relation === 'self' ? 'You' : p.relation}
            onPress={() => router.push(`/carevault/profile/${p.id}`)}
            leading={<ProfileAvatar profile={p} size={32} />}
          />
        ))}
        <SettingsRow
          icon={Plus}
          label="Add family member"
          onPress={() => router.push('/carevault/profile/new')}
        />
      </SettingsSection>

      <SettingsSection title="Security">
        {pinOn.data !== false ? (
          <>
            <SettingsRow
              icon={KeyRound}
              label="Change PIN"
              onPress={() => router.push('/carevault/change-pin')}
            />
            <SettingsRow
              icon={Fingerprint}
              label="Fingerprint / face unlock"
              right={
                <Switch
                  accessibilityLabel="Fingerprint or face unlock"
                  value={biometrics}
                  onValueChange={(v) => void toggleBiometrics(v)}
                  trackColor={{ true: '#3E7A5A' }}
                />
              }
            />
            <SettingsRow
              icon={Timer}
              label="Auto-lock"
              value={
                AUTO_LOCK_OPTIONS.find((o) => o.id === String(autoLock))?.label ?? `${autoLock}s`
              }
              onPress={() => setLockOpen(true)}
            />
            <SettingsRow
              icon={ShieldOff}
              label="Remove PIN lock"
              detail="Open the app without a PIN"
              destructive
              onPress={async () => {
                if (
                  await confirmAsync(
                    'Remove the PIN lock?',
                    'Anyone who opens this phone will be able to open CareVault. Your records stay encrypted on the phone.',
                    'Continue',
                    true,
                  )
                )
                  router.push('/carevault/remove-pin');
              }}
            />
          </>
        ) : (
          <SettingsRow
            icon={KeyRound}
            label="Turn PIN lock on"
            detail="Protect CareVault with a PIN again"
            onPress={async () => {
              await setSetting(db, 'pin_enabled', 'true');
              useAppStore.getState().setNeedsPin(true);
            }}
          />
        )}
        <SettingsRow
          icon={ShieldOff}
          label="Block screenshots"
          detail="Hides documents from screenshots and screen recording"
          right={
            <Switch
              accessibilityLabel="Block screenshots"
              value={blockShots}
              onValueChange={(v) => void setScreenshotBlock(v)}
              trackColor={{ true: '#3E7A5A' }}
            />
          }
        />
      </SettingsSection>

      <SettingsSection title="Reminders">
        <SettingsRow
          icon={Bell}
          label="Follow-up reminder time"
          detail="Evening before a follow-up (7:00 AM on the day)"
          value={formatClock(reminderTime.data ?? '19:00')}
          onPress={() => setTimeOpen(true)}
        />
      </SettingsSection>

      <SettingsSection title="Appearance">
        <View className="gap-2 p-3">
          <View className="flex-row items-center gap-3 px-1">
            <Palette size={22} color="#3E7A5A" />
            <Text className="text-base text-neutral-900 dark:text-neutral-50">Theme (same as PERAI)</Text>
          </View>
          <SegmentedControl
            value={themePref}
            onChange={pickTheme}
            options={(['system', 'light', 'dark'] as const).map((t) => ({
              value: t,
              label: THEME_LABEL[t],
            }))}
          />
        </View>
      </SettingsSection>

      <SettingsSection title="PERAI Ask">
        <SettingsRow
          icon={Sparkles}
          label="Answer from health records"
          detail="PERAI's Ask can read your visits, medicines, labs and vitals to answer. What it needs for a question is sent to the AI."
          right={
            <Switch
              accessibilityLabel="Let Ask use health records"
              value={askHealth.data !== 'false'}
              onValueChange={(v) => void setAskHealth(v)}
              trackColor={{ true: '#3E7A5A' }}
            />
          }
        />
      </SettingsSection>

      <SettingsSection title="Smart reading">
        <SettingsRow
          icon={Sparkles}
          label={strings.ai.settingsRow}
          detail="Read scanned papers with AI (optional)"
          onPress={() => router.push('/carevault/ai-settings')}
        />
      </SettingsSection>

      <SettingsSection title="Medicines">
        <SettingsRow
          icon={BatteryCharging}
          label="Reliable reminders"
          detail="Make sure medicine reminders always fire"
          onPress={() => router.push('/carevault/battery-guide')}
        />
        <SettingsRow icon={FlaskConical} label="Lab trends" onPress={() => router.push('/carevault/labs')} />
      </SettingsSection>

      <SettingsSection title="Your data">
        <SettingsRow icon={Wallet} label="Spending" onPress={() => router.push('/carevault/spending')} />
        <SettingsRow
          icon={Cloud}
          label="Cloud backup"
          detail="Automatic encrypted backup"
          onPress={() => router.push('/carevault/cloud-backup')}
        />
        <SettingsRow
          icon={DatabaseBackup}
          label="Backup & restore"
          onPress={() => router.push('/carevault/backup')}
        />
      </SettingsSection>

      <SettingsSection title="About">
        <SettingsRow
          icon={Users}
          label="CareVault"
          value={`v${Constants.expoConfig?.version ?? '0.1.0'}`}
        />
        <SettingsRow
          icon={Download}
          label="Check for app updates"
          detail="Only contacts the update server when you tap this"
          onPress={() => void checkForUpdates()}
        />
        <View className="px-4 py-3">
          <Text className="text-base text-neutral-700 dark:text-neutral-300">
            {strings.onboarding.privacyNote}
          </Text>
          <Text className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
            No accounts, no analytics, no ads. Your records are encrypted on this phone.
          </Text>
        </View>
      </SettingsSection>

      {busy ? <Text className="text-center text-base text-neutral-500">Working…</Text> : null}

      <PickerSheet
        visible={lockOpen}
        onClose={() => setLockOpen(false)}
        title="Auto-lock after"
        options={AUTO_LOCK_OPTIONS}
        onPick={(id) => void pickAutoLock(id)}
      />
      <PickerSheet
        visible={timeOpen}
        onClose={() => setTimeOpen(false)}
        title="Remind me the evening before at"
        options={REMINDER_TIMES.map((t) => ({ id: t, label: formatClock(t) }))}
        onPick={(t) => void pickReminderTime(t)}
      />
    </ScrollView>
  );
}
