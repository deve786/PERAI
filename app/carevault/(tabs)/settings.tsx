import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Switch, View } from 'react-native';

import { BottomSheet, SheetAction } from '@/components/BottomSheet';
import { useTheme } from '@/expense/theme';
import { ListCard, ListRow, T } from '@/expense/ui';
import { useDb } from '@cv/db/DbProvider';
import { useDbQuery } from '@cv/db/useDbQuery';
import { useProfiles } from '@cv/features/profiles/hooks';
import { rescheduleAllReminders } from '@cv/features/reminders/sync';
import { authenticateBiometric, biometricsAvailable } from '@cv/features/security/biometrics';
import { getSetting, setSetting } from '@cv/features/settings/queries';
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

const RELATION_LABEL: Record<string, string> = {
  self: 'You',
  spouse: 'Spouse',
  father: 'Father',
  mother: 'Mother',
  son: 'Son',
  daughter: 'Daughter',
  other: 'Family',
};

/** Grey sentence-case heading above a card — the same as PERAI's own Settings. */
function GroupLabel({ children }: { children: string }) {
  return (
    <T size={14} weight="600" sub style={{ marginTop: 20, marginBottom: 6 }}>
      {children}
    </T>
  );
}

/**
 * Health settings: only what belongs to health records. Appearance, Ask, updates and backup live in
 * PERAI's one Settings and one Backup & restore screen, so nothing here has a twin elsewhere.
 */
export default function HealthSettingsScreen() {
  const router = useRouter();
  const db = useDb();
  const profiles = useProfiles();
  const { c } = useTheme();

  const autoLock = useAppStore((s) => s.autoLockSeconds);
  const biometrics = useAppStore((s) => s.biometricsEnabled);
  const blockShots = useAppStore((s) => s.blockScreenshots);

  const reminderTime = useDbQuery((d) => getSetting(d, 'follow_up_reminder_time'), []);
  const pinOn = useDbQuery(async (d) => (await getSetting(d, 'pin_enabled')) !== 'false', []);

  const [lockOpen, setLockOpen] = useState(false);
  const [timeOpen, setTimeOpen] = useState(false);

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

  const removePin = async () => {
    if (
      await confirmAsync(
        'Remove the PIN lock?',
        'Anyone who opens this phone will be able to open your health records. They stay encrypted on the phone.',
        'Continue',
        true,
      )
    )
      router.push('/carevault/remove-pin');
  };

  const pinEnabled = pinOn.data !== false;
  const switchTrack = { true: c.accent };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.bg }}
      contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 48 }}
    >
      <GroupLabel>Family</GroupLabel>
      <ListCard>
        {profiles.map((p) => (
          <ListRow
            key={p.id}
            icon="person-circle-outline"
            label={p.name}
            sub={RELATION_LABEL[p.relation] ?? p.relation}
            onPress={() => router.push(`/carevault/profile/${p.id}`)}
          />
        ))}
        <ListRow
          icon="person-add-outline"
          iconColor={c.accent}
          label="Add family member"
          onPress={() => router.push('/carevault/profile/new')}
          last
        />
      </ListCard>

      <GroupLabel>Lock & privacy</GroupLabel>
      <ListCard>
        {pinEnabled ? (
          <>
            <ListRow icon="keypad-outline" label="Change PIN" onPress={() => router.push('/carevault/change-pin')} />
            <ListRow
              icon="finger-print-outline"
              label="Fingerprint / face unlock"
              right={
                <Switch
                  accessibilityLabel="Fingerprint or face unlock"
                  value={biometrics}
                  onValueChange={(v) => void toggleBiometrics(v)}
                  trackColor={switchTrack}
                />
              }
            />
            <ListRow
              icon="timer-outline"
              label="Lock after"
              value={AUTO_LOCK_OPTIONS.find((o) => o.id === String(autoLock))?.label ?? `${autoLock}s`}
              onPress={() => setLockOpen(true)}
            />
          </>
        ) : (
          <ListRow
            icon="lock-closed-outline"
            iconColor={c.accent}
            label="Turn PIN lock on"
            sub="Ask for a PIN before showing health records"
            onPress={async () => {
              await setSetting(db, 'pin_enabled', 'true');
              useAppStore.getState().setNeedsPin(true);
            }}
          />
        )}
        <ListRow
          icon="eye-off-outline"
          label="Block screenshots"
          sub="Hides papers from screenshots and screen recording"
          right={
            <Switch
              accessibilityLabel="Block screenshots"
              value={blockShots}
              onValueChange={(v) => void setScreenshotBlock(v)}
              trackColor={switchTrack}
            />
          }
          last={!pinEnabled}
        />
        {pinEnabled ? (
          <ListRow
            icon="lock-open-outline"
            iconColor={c.danger}
            label="Remove PIN lock"
            onPress={() => void removePin()}
            chevron={false}
            last
          />
        ) : null}
      </ListCard>

      <GroupLabel>Reminders</GroupLabel>
      <ListCard>
        <ListRow
          icon="notifications-outline"
          label="Follow-up reminder"
          sub="The evening before a follow-up, and 7:00 AM on the day"
          value={formatClock(reminderTime.data ?? '19:00')}
          onPress={() => setTimeOpen(true)}
        />
        <ListRow
          icon="battery-charging-outline"
          label="Make reminders reliable"
          sub="Phone settings that stop medicine reminders being missed"
          onPress={() => router.push('/carevault/battery-guide')}
          last
        />
      </ListCard>

      <GroupLabel>Records</GroupLabel>
      <ListCard>
        <ListRow icon="flask-outline" label="Lab trends" onPress={() => router.push('/carevault/labs')} />
        <ListRow icon="wallet-outline" label="Health spending" onPress={() => router.push('/carevault/spending')} />
        <ListRow
          icon="scan-outline"
          label={strings.ai.settingsRow}
          sub="Read scanned papers with AI (optional)"
          onPress={() => router.push('/carevault/ai-settings')}
          last
        />
      </ListCard>

      <GroupLabel>Backup</GroupLabel>
      <ListCard>
        <ListRow
          icon="cloud-done-outline"
          iconColor={c.accent}
          label="Backup & restore"
          sub="Together with your notes and money"
          onPress={() => router.push('/account')}
          last
        />
      </ListCard>

      <View style={{ marginTop: 20, gap: 4 }}>
        <T size={13} sub style={{ lineHeight: 18 }}>{strings.onboarding.privacyNote}</T>
        <T size={13} sub style={{ lineHeight: 18 }}>
          Health records are encrypted on this phone. Appearance, Ask and updates are in PERAI&apos;s Settings.
        </T>
      </View>

      <BottomSheet visible={lockOpen} onClose={() => setLockOpen(false)} title="Lock after">
        {AUTO_LOCK_OPTIONS.map((o) => (
          <SheetAction
            key={o.id}
            label={o.label}
            hint={String(autoLock) === o.id ? 'Current' : undefined}
            onPress={() => void pickAutoLock(o.id)}
          />
        ))}
      </BottomSheet>
      <BottomSheet visible={timeOpen} onClose={() => setTimeOpen(false)} title="Remind me the evening before at">
        {REMINDER_TIMES.map((t) => (
          <SheetAction
            key={t}
            label={formatClock(t)}
            hint={(reminderTime.data ?? '19:00') === t ? 'Current' : undefined}
            onPress={() => void pickReminderTime(t)}
          />
        ))}
      </BottomSheet>
    </ScrollView>
  );
}
