import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';

import { getDb } from '@cv/db/client';
import { getLastBackupAt } from '@cv/features/backup/service';
import { CLOUD_MESSAGES } from '@cv/features/cloud/messages';
import { cloudAccount, CloudError, restoreFromCloud, type RestoreStep } from '@cv/features/cloud/service';
import { readState, subscribeState } from '@cv/features/cloud/state';
import { useAppStore } from '@cv/store/app';
import { useTheme } from '@/expense/theme';
import { Button, Field, T } from '@/expense/ui';
import { backUpHealth, connectHealthBackup } from '@/sync/healthBackup';

/** A readable sentence for whatever a health backup step threw. */
export function healthReason(err: unknown): string {
  if (err instanceof CloudError) return CLOUD_MESSAGES[err.code];
  return err instanceof Error ? err.message : String(err);
}

const STEP_TEXT: Record<RestoreStep, string> = {
  signin: 'Signing in…',
  database: 'Downloading records…',
  files: 'Downloading papers…',
  replace: 'Putting it in place…',
};

export interface HealthBackupStatus {
  /** Turned on for this phone (the data key is here). Null while loading. */
  connected: boolean | null;
  /** Last successful cloud backup. */
  lastAt: string | null;
  /** Changes since the last cloud backup. */
  dirty: boolean;
  /** Last file copy made on this phone. */
  fileAt: string | null;
  refresh: () => Promise<void>;
  /** Turns health backup on with the account password, then backs up once. Says whether a cloud copy already existed. */
  connect: (email: string, password: string) => Promise<{ hasBackup: boolean }>;
  /** Replaces the health records on this phone with the cloud copy. */
  restore: (email: string, password: string, onStep: (text: string) => void) => Promise<void>;
}

/**
 * Health records' part of the one backup screen. They are encrypted on the phone with a key opened by the
 * account password, which is why turning them on and restoring them asks for the password once more.
 */
export function useHealthBackup(): HealthBackupStatus {
  const [connected, setConnected] = useState<boolean | null>(null);
  const [lastAt, setLastAt] = useState<string | null>(readState().lastBackupAt);
  const [dirty, setDirty] = useState<boolean>(readState().dirty);
  const [fileAt, setFileAt] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setConnected((await cloudAccount()) !== null);
      setFileAt((await getLastBackupAt(await getDb())) || null);
    } catch {
      setConnected(false);
    }
    const s = readState();
    setLastAt(s.lastBackupAt);
    setDirty(s.dirty);
  }, []);

  useEffect(() => {
    void refresh();
    return subscribeState((s) => {
      setLastAt(s.lastBackupAt);
      setDirty(s.dirty);
    });
  }, [refresh]);

  const connect = useCallback(
    async (email: string, password: string) => {
      const result = await connectHealthBackup(email, password);
      if (!result.hasBackup) await backUpHealth();
      await refresh();
      return result;
    },
    [refresh],
  );

  const restore = useCallback(
    async (email: string, password: string, onStep: (text: string) => void) => {
      await restoreFromCloud(email, password, (step, detail) => onStep(`${STEP_TEXT[step]}${detail ? ` ${detail}` : ''}`));
      await getDb();
      useAppStore.getState().bumpDataVersion();
      await refresh();
    },
    [refresh],
  );

  return { connected, lastAt, dirty, fileAt, refresh, connect, restore };
}

/** Asks for the account password inline, under the row that needs it. */
export function PasswordPrompt({
  hint,
  actionLabel,
  busyLabel,
  destructive,
  onSubmit,
  onCancel,
}: {
  hint: string;
  actionLabel: string;
  busyLabel: string | null;
  destructive?: boolean;
  onSubmit: (password: string) => void;
  onCancel: () => void;
}) {
  const { c } = useTheme();
  const [password, setPassword] = useState('');
  const busy = busyLabel !== null;
  return (
    <View style={{ paddingVertical: 12, gap: 10 }}>
      <T size={13} sub style={{ lineHeight: 18 }}>{hint}</T>
      <Field
        value={password}
        onChangeText={setPassword}
        placeholder="Backup password"
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        editable={!busy}
        containerStyle={{ marginBottom: 0 }}
      />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button
          title={busyLabel ?? actionLabel}
          onPress={() => onSubmit(password)}
          disabled={busy || password.length === 0}
          style={{ flex: 1, ...(destructive ? { backgroundColor: c.danger } : null) }}
        />
        <Button title="Cancel" kind="ghost" onPress={onCancel} disabled={busy} />
      </View>
    </View>
  );
}
