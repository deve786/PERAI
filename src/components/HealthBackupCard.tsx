import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { getDb } from '@cv/db/client';
import { cloudAccount } from '@cv/features/cloud/service';
import { readState, subscribeState } from '@cv/features/cloud/state';
import { getLastBackupAt } from '@cv/features/backup/service';
import { shortDate, timeLabel } from '@/format';
import { useTheme } from '@/expense/theme';
import { Button, Card, T } from '@/expense/ui';

const when = (iso: string | null | undefined): string | null =>
  iso ? `${shortDate(iso)}, ${timeLabel(iso)}` : null;

/**
 * Health records on PERAI's backup screen, so there is one place to look.
 *
 * The record backup above covers notes and money. Health records are encrypted
 * on the phone with their own key before they leave it, so they have their own
 * button — but they sit here, with the same words and the same last-backed-up
 * line, instead of in a second app.
 */
export function HealthBackupCard() {
  const router = useRouter();
  const { c } = useTheme();
  const [cloudAt, setCloudAt] = useState<string | null>(readState().lastBackupAt);
  const [fileAt, setFileAt] = useState<string | null>(null);
  const [account, setAccount] = useState<string | null>(null);
  const [dirty, setDirty] = useState<boolean>(readState().dirty);

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const db = await getDb();
        const last = await getLastBackupAt(db);
        if (live) setFileAt(last || null);
        const acct = await cloudAccount();
        if (live) setAccount(acct?.email ?? null);
      } catch {
        // The card still opens the screens that explain what is wrong.
      }
    })();
    const off = subscribeState((s) => {
      setCloudAt(s.lastBackupAt);
      setDirty(s.dirty);
    });
    return () => {
      live = false;
      off();
    };
  }, []);

  const cloudLine = account
    ? cloudAt
      ? `Last backed up ${when(cloudAt)}${dirty ? ' · changes waiting' : ''}`
      : 'Signed in, not backed up yet'
    : 'Not turned on yet';

  return (
    <Card style={{ gap: 12, padding: 18 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View
          style={{
            width: 40, height: 40, borderRadius: 20, backgroundColor: `${c.accent}22`,
            alignItems: 'center', justifyContent: 'center',
          }}
        >
          <Ionicons name="medkit-outline" size={20} color={c.accent} />
        </View>
        <View style={{ flex: 1 }}>
          <T size={17} weight="700">Health records</T>
          <T size={13} sub>Visits, medicines, lab results and scanned papers</T>
        </View>
      </View>

      <T size={14} sub style={{ lineHeight: 20 }}>
        Backed up with everything else when you press Back up now, and encrypted on this phone first, so only you can open it.
      </T>
      <T size={15}>{cloudLine}</T>
      {fileAt ? <T size={13} sub>File copy saved {when(fileAt)}</T> : null}

      <View style={{ gap: 10 }}>
        {account ? (
          <Button
            title="Restore health records"
            kind="ghost"
            icon="cloud-download-outline"
            onPress={() => router.push('/carevault/cloud-restore' as never)}
          />
        ) : (
          <Button
            title="Turn on health backup"
            icon="cloud-upload-outline"
            onPress={() => router.push('/carevault/cloud-backup' as never)}
          />
        )}
        <Button
          title="Save a file copy"
          kind="ghost"
          icon="download-outline"
          onPress={() => router.push('/carevault/backup' as never)}
        />
      </View>
    </Card>
  );
}
