import { useRouter } from 'expo-router';
import { Cloud, CloudUpload, KeyRound, LogOut, Trash2 } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Switch, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { Button, Input, Screen } from '@cv/components/ui';
import { useDb } from '@cv/db/DbProvider';
import { useDbQuery } from '@cv/db/useDbQuery';
import { CredentialsForm } from '@cv/features/cloud/components/CredentialsForm';
import { CLOUD_MESSAGES } from '@cv/features/cloud/messages';
import { MIN_PASSWORD } from '@cv/features/cloud/crypto';
import {
  changeCloudPassword,
  cloudAccount,
  cloudConfigured,
  CloudError,
  deleteCloudCopy,
  runCloudBackup,
  signInCloud,
  signOutCloud,
  signUpCloud,
} from '@cv/features/cloud/service';
import { readState, subscribeState, type CloudState } from '@cv/features/cloud/state';
import { SettingsRow, SettingsSection } from '@cv/features/settings/components/SettingsRow';
import { getSetting, setSetting } from '@cv/features/settings/queries';
import { confirmAsync } from '@cv/lib/confirm';
import { toast } from '@cv/store/toast';

const when = (iso: string | null): string =>
  iso
    ? new Date(iso).toLocaleString('en-IN', {
        day: 'numeric',
        month: 'short',
        hour: 'numeric',
        minute: '2-digit',
      })
    : 'never';

function ChangePassword({ onDone }: { onDone: () => void }) {
  const [oldPw, setOldPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <View className="gap-3">
      <Input
        label="Current password"
        secureTextEntry
        autoCapitalize="none"
        value={oldPw}
        onChangeText={setOldPw}
      />
      <Input
        label="New password"
        secureTextEntry
        autoCapitalize="none"
        value={newPw}
        onChangeText={setNewPw}
      />
      {error ? <Text className="text-base text-red-600">{error}</Text> : null}
      <Button
        title="Change password"
        fullWidth
        loading={busy}
        onPress={async () => {
          setError(null);
          if (newPw.length < MIN_PASSWORD)
            return setError(`Use at least ${MIN_PASSWORD} characters.`);
          setBusy(true);
          try {
            await changeCloudPassword(oldPw, newPw);
            toast.success('Password changed');
            onDone();
          } catch (e) {
            setError(CLOUD_MESSAGES[e instanceof CloudError ? e.code : 'server']);
          } finally {
            setBusy(false);
          }
        }}
      />
    </View>
  );
}

export default function CloudBackupScreen() {
  const db = useDb();
  const router = useRouter();
  const [state, setState] = useState<CloudState>(readState());
  const [email, setEmail] = useState<string | null | undefined>(undefined);
  const [mode, setMode] = useState<'create' | 'signin'>('create');
  const [changing, setChanging] = useState(false);
  const wifi = useDbQuery(async (d) => (await getSetting(d, 'cloud_wifi_only')) !== 'false', []);

  useEffect(() => subscribeState(setState), []);
  useEffect(() => {
    void cloudAccount().then((a) => setEmail(a?.email ?? null));
  }, []);

  if (!cloudConfigured()) {
    return (
      <Screen noTopInset>
        <Text className="text-base text-neutral-700 dark:text-neutral-300">
          Cloud backup is not set up in this build.
        </Text>
      </Screen>
    );
  }
  if (email === undefined) return <Screen noTopInset>{null}</Screen>;

  const backupNow = async () => {
    try {
      const r = await runCloudBackup(db, { force: true });
      toast.success(r ? 'Backed up' : 'Nothing to do right now');
    } catch (e) {
      toast.error(CLOUD_MESSAGES[e instanceof CloudError ? e.code : 'server']);
    }
  };

  return (
    <Screen noTopInset>
      <Text className="text-base text-neutral-700 dark:text-neutral-300">
        Keeps an encrypted copy of your records and documents in the cloud, updated automatically
        about a minute after you add, change or delete anything. Everything is encrypted on this
        phone before it is uploaded, so nobody else, including the server, can read it.
      </Text>

      {email === null ? (
        <>
          <View className="gap-1 rounded-card border border-amber-500 bg-amber-50 p-3 dark:bg-neutral-900">
            <Text className="text-base font-semibold text-neutral-900 dark:text-neutral-50">
              Remember your password
            </Text>
            <Text className="text-sm text-neutral-700 dark:text-neutral-300">
              Your password protects the encryption. There is no “forgot password” for your backup:
              if you forget it, nobody can open the backup. You can change it while you are signed
              in.
            </Text>
          </View>
          <View className="flex-row gap-2">
            <Button
              title="Create account"
              variant={mode === 'create' ? 'primary' : 'secondary'}
              onPress={() => setMode('create')}
            />
            <Button
              title="Sign in"
              variant={mode === 'signin' ? 'primary' : 'secondary'}
              onPress={() => setMode('signin')}
            />
          </View>
          {mode === 'signin' ? (
            <Text className="text-sm text-neutral-600 dark:text-neutral-400">
              Signing in here makes this phone’s data the new cloud backup. To bring an existing
              backup onto this phone instead, use Restore below.
            </Text>
          ) : null}
          <CredentialsForm
            key={mode}
            confirm={mode === 'create'}
            submitLabel={mode === 'create' ? 'Create account and back up' : 'Sign in and back up'}
            onSubmit={async (e, p) => {
              if (mode === 'create') await signUpCloud(e, p);
              else {
                const r = await signInCloud(e, p);
                if (
                  r.hasBackup &&
                  !(await confirmAsync(
                    'Replace the cloud backup?',
                    'This account already has a backup. It will be replaced by the data on this phone.',
                    'Replace',
                    true,
                  ))
                ) {
                  await signOutCloud();
                  return;
                }
              }
              setEmail((e as string).trim().toLowerCase());
              toast.success('Cloud backup is on');
            }}
          />
        </>
      ) : (
        <>
          <SettingsSection title="Account">
            <SettingsRow icon={Cloud} label={email} detail="Signed in" />
          </SettingsSection>
          <SettingsSection title="Status">
            <SettingsRow
              icon={CloudUpload}
              label={
                state.running
                  ? 'Backing up…'
                  : state.dirty
                    ? 'Changes waiting to be backed up'
                    : 'Up to date'
              }
              detail={`Last backup: ${when(state.lastBackupAt)}`}
            />
            {state.lastError ? (
              <SettingsRow label="Last problem" detail={state.lastError} destructive />
            ) : null}
            <SettingsRow
              label="Back up on Wi-Fi only"
              detail="Saves mobile data"
              right={
                <Switch
                  accessibilityLabel="Back up on Wi-Fi only"
                  value={wifi.data ?? true}
                  onValueChange={(v) =>
                    void setSetting(db, 'cloud_wifi_only', v ? 'true' : 'false').then(() =>
                      wifi.refresh(),
                    )
                  }
                  trackColor={{ true: '#3E7A5A' }}
                />
              }
            />
          </SettingsSection>
          <Button
            title="Back up now"
            icon={CloudUpload}
            fullWidth
            loading={state.running}
            onPress={() => void backupNow()}
          />

          {changing ? (
            <ChangePassword onDone={() => setChanging(false)} />
          ) : (
            <SettingsSection title="Security">
              <SettingsRow
                icon={KeyRound}
                label="Change password"
                onPress={() => setChanging(true)}
              />
            </SettingsSection>
          )}

          <SettingsSection title="Account actions">
            <SettingsRow
              icon={LogOut}
              label="Sign out"
              detail="Automatic backups stop on this phone"
              onPress={async () => {
                if (
                  await confirmAsync(
                    'Sign out?',
                    'Automatic backups stop on this phone. The cloud copy stays.',
                    'Sign out',
                  )
                ) {
                  await signOutCloud();
                  setEmail(null);
                }
              }}
            />
            <SettingsRow
              icon={Trash2}
              label="Delete my cloud backup"
              destructive
              onPress={async () => {
                if (
                  await confirmAsync(
                    'Delete the cloud backup?',
                    'The copy in the cloud is removed. Your data on this phone is not touched.',
                    'Delete',
                    true,
                  )
                ) {
                  try {
                    await deleteCloudCopy();
                    await signOutCloud();
                    setEmail(null);
                    toast.success('Cloud backup deleted');
                  } catch {
                    toast.error('Could not delete. Are you online?');
                  }
                }
              }}
            />
          </SettingsSection>
        </>
      )}

      <SettingsSection title="Restore">
        <SettingsRow
          icon={Cloud}
          label="Restore from cloud backup"
          detail="Replace the data on this phone with your cloud backup"
          onPress={() => router.push('/carevault/cloud-restore')}
        />
      </SettingsSection>
    </Screen>
  );
}
