import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { Stack, useRouter } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { DatabaseBackup, FileUp, Upload } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, View } from 'react-native';
import { sql } from 'drizzle-orm';
import { Text } from '@cv/components/ui/Text';

import { Button, Card, Input, Screen } from '@cv/components/ui';
import { getDb } from '@cv/db/client';
import { useDb, useDbReload } from '@cv/db/DbProvider';
import { useDbQuery } from '@cv/db/useDbQuery';
import { BackupCryptoError } from '@cv/features/backup/crypto';
import {
  checkRestoredFiles,
  createBackup,
  daysSinceBackup,
  getLastBackupAt,
  restoreBackup,
  RestoreError,
  type BackupStep,
} from '@cv/features/backup/service';
import { confirmAsync } from '@cv/lib/confirm';
import { useAppStore } from '@cv/store/app';
import { toast } from '@cv/store/toast';

const MIN_PASSWORD = 8;

const STEP_TEXT: Record<BackupStep, string> = {
  prepare: 'Preparing your data…',
  compress: 'Packing documents…',
  encrypt: 'Encrypting (this can take a few seconds)…',
  decrypt: 'Unlocking backup (this can take a few seconds)…',
  extract: 'Unpacking…',
  replace: 'Restoring your data…',
};

function lastBackupText(iso: string): string {
  const d = daysSinceBackup(iso);
  if (d === null) return 'No backup yet';
  if (d <= 0) return 'Last backup: today';
  return `Last backup: ${d} day${d === 1 ? '' : 's'} ago`;
}

export default function BackupScreen() {
  const db = useDb();
  const reload = useDbReload();
  const router = useRouter();
  const last = useDbQuery((d) => getLastBackupAt(d), []);

  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [step, setStep] = useState<BackupStep | null>(null);

  const [picked, setPicked] = useState<{ file: File; name: string } | null>(null);
  const [restorePw, setRestorePw] = useState('');
  const [restoreError, setRestoreError] = useState<string | null>(null);

  const busy = step !== null;
  const pwError =
    pw.length > 0 && pw.length < MIN_PASSWORD
      ? `Use at least ${MIN_PASSWORD} characters`
      : pw2 && pw !== pw2
        ? 'Passwords do not match'
        : undefined;

  const create = async () => {
    if (pw.length < MIN_PASSWORD || pw !== pw2) return;
    try {
      const file = await createBackup(db, pw, setStep);
      setStep(null);
      setPw('');
      setPw2('');
      last.refresh();
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(file.uri, {
          mimeType: 'application/octet-stream',
          dialogTitle: 'Save your CareVault backup',
        });
      }
      try {
        file.delete();
      } catch {
        // temp copy already gone
      }
      toast.success('Backup created');
    } catch {
      setStep(null);
      toast.error('Could not create the backup.');
    }
  };

  const choose = async () => {
    const res = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
    if (res.canceled || res.assets.length === 0) return;
    const a = res.assets[0];
    setPicked({ file: new File(a.uri), name: a.name });
  };

  const restore = async () => {
    if (!picked || !restorePw) return;
    setRestoreError(null);
    const ok = await confirmAsync(
      'Replace all data on this phone?',
      'Everything currently in CareVault (visits, documents, expenses) will be replaced by the contents of this backup. This cannot be undone.',
      'Restore',
      true,
    );
    if (!ok) return;
    try {
      const manifest = await restoreBackup(picked.file, restorePw, setStep);
      await reload();
      useAppStore.getState().bumpDataVersion();
      setStep(null);
      // Say what came back, so "restored" can be checked against what the backup held. The
      // screen is rebuilt by the reload, so this is an alert rather than text on the screen.
      let have = -1;
      try {
        const fresh = await getDb();
        have = (await fresh.get<{ v: number }>(sql`SELECT count(*) AS v FROM visits WHERE deleted_at IS NULL`))?.v ?? 0;
      } catch {
        // the alert below still says what the backup held
      }
      let papers = '';
      try {
        const report = await checkRestoredFiles(await getDb());
        papers = report.documents
          ? ` Papers: ${report.found} of ${report.documents} files found${
              report.found < report.documents ? ` (folder holds: ${report.layout.join(', ') || 'nothing'})` : ''
            }.`
          : '';
      } catch {
        // the counts above still show
      }
      const held = `The backup held ${manifest.counts.visits} visits and ${manifest.counts.documents} documents.`;
      Alert.alert(
        have > 0 || manifest.counts.visits === 0 ? 'Backup restored' : 'Restored, but no visits found',
        have >= 0 ? `${held} This phone now has ${have} visits.${papers}` : held,
      );
      router.replace('/carevault');
    } catch (e) {
      setStep(null);
      // Shown on the screen as well as in a toast, so the reason can always be read.
      const reason =
        e instanceof BackupCryptoError || e instanceof RestoreError
          ? e.message
          : `Could not restore this backup. Your current data was not changed. (${e instanceof Error ? `${e.name}: ${e.message}` : String(e)})`.slice(0, 300);
      setRestoreError(reason);
      toast.error(reason);
    }
  };

  return (
    <Screen noTopInset>
      <Stack.Screen options={{ title: 'Health records file' }} />

      {busy ? (
        <Card className="items-center gap-2 border-accent">
          <Text className="text-base font-medium text-neutral-900 dark:text-neutral-50">
            {STEP_TEXT[step]}
          </Text>
          <Text className="text-sm text-neutral-500">Please keep the app open.</Text>
        </Card>
      ) : null}

      <Text className="text-base text-neutral-600 dark:text-neutral-400">
        {lastBackupText(last.data ?? '')}
      </Text>

      <Card className="gap-3">
        <View className="flex-row items-center gap-2">
          <DatabaseBackup size={22} color="#3E7A5A" />
          <Text
            accessibilityRole="header"
            className="text-lg font-semibold text-neutral-900 dark:text-neutral-50"
          >
            Create a backup
          </Text>
        </View>
        <Text className="text-base text-neutral-600 dark:text-neutral-400">
          Saves your data and all documents in one encrypted file you can keep on Google Drive or
          WhatsApp. If you forget the password, the backup cannot be opened — there is no reset.
        </Text>
        <Input
          label="Backup password"
          secureTextEntry
          autoCapitalize="none"
          value={pw}
          onChangeText={setPw}
          editable={!busy}
        />
        <Input
          label="Confirm password"
          secureTextEntry
          autoCapitalize="none"
          value={pw2}
          onChangeText={setPw2}
          error={pwError}
          editable={!busy}
        />
        <Button
          title="Create backup"
          icon={Upload}
          fullWidth
          disabled={busy || pw.length < MIN_PASSWORD || pw !== pw2}
          onPress={() => void create()}
        />
      </Card>

      <Card className="gap-3">
        <View className="flex-row items-center gap-2">
          <FileUp size={22} color="#3E7A5A" />
          <Text
            accessibilityRole="header"
            className="text-lg font-semibold text-neutral-900 dark:text-neutral-50"
          >
            Restore from a backup
          </Text>
        </View>
        <Text className="text-base text-neutral-600 dark:text-neutral-400">
          Restoring replaces everything on this phone with the backup. Reminders are set up again
          automatically, and you will choose a new PIN if this is a new phone.
        </Text>
        <Button
          title={picked ? 'Choose a different file' : 'Choose backup file'}
          variant="secondary"
          fullWidth
          disabled={busy}
          onPress={() => void choose()}
        />
        {picked ? (
          <>
            <Text className="text-sm text-neutral-700 dark:text-neutral-300">
              Selected: {picked.name}
            </Text>
            <Input
              label="Backup password"
              secureTextEntry
              autoCapitalize="none"
              value={restorePw}
              onChangeText={(v) => {
                setRestorePw(v);
                setRestoreError(null);
              }}
              editable={!busy}
            />
            <Button
              title="Restore"
              variant="danger"
              fullWidth
              disabled={busy || !restorePw}
              onPress={() => void restore()}
            />
            {restoreError ? (
              <Text accessibilityLiveRegion="polite" className="text-base text-red-600">
                {restoreError}
              </Text>
            ) : null}
          </>
        ) : null}
      </Card>
    </Screen>
  );
}
