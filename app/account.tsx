import { useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { logFail, logOk } from '@/log';
import { getSupabase, isConfigured } from '@/sync/client';
import { useSync } from '@/sync/useSync';
import { useSync as useMoneySync } from '@/expense/sync/useSync';
import { exportCsv } from '@/expense/csv';
import { showDialog } from '@/dialogStore';
import { timeLabel, shortDate } from '@/format';
import { useTheme } from '@/expense/theme';
import { Button, Card, Field, ListCard, ListRow, Screen, T, TopBar } from '@/expense/ui';
import { KeyboardLift } from '@/components/KeyboardLift';
import { healthReason, PasswordPrompt, useHealthBackup } from '@/components/HealthBackup';
import { backUpHealth } from '@/sync/healthBackup';

const when = (iso: string | null | undefined): string | null =>
  iso ? `${shortDate(iso)}, ${timeLabel(iso)}` : null;

/** The newest of several timestamps. */
const newest = (...isos: (string | null | undefined)[]): string | null =>
  isos.filter((x): x is string => !!x).sort().pop() ?? null;

/** Grey sentence-case heading above a card. */
function GroupLabel({ children }: { children: string }) {
  return (
    <T size={14} weight="600" sub style={{ marginTop: 8, marginBottom: -6 }}>
      {children}
    </T>
  );
}

/** Round tinted icon beside a title and a line or two of explanation. */
function StatusCard({ icon, tone, title, children, busy }: {
  icon: keyof typeof Ionicons.glyphMap; tone: string; title: string; children: ReactNode; busy?: boolean;
}) {
  return (
    <Card style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 14, padding: 18 }}>
      <View style={{
        width: 46, height: 46, borderRadius: 23, backgroundColor: `${tone}22`,
        alignItems: 'center', justifyContent: 'center',
      }}>
        {busy ? <ActivityIndicator color={tone} /> : <Ionicons name={icon} size={22} color={tone} />}
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <T size={17} weight="700">{title}</T>
        {children}
      </View>
    </Card>
  );
}

/** A small round mark at the end of a row: done, waiting, or off. */
function StateMark({ state }: { state: 'done' | 'waiting' | 'off' }) {
  const { c } = useTheme();
  const name = state === 'done' ? 'checkmark-circle' : state === 'waiting' ? 'ellipsis-horizontal-circle' : 'remove-circle-outline';
  const color = state === 'done' ? c.good : state === 'waiting' ? c.warn : c.faint;
  return <Ionicons name={name} size={20} color={color} />;
}

type Prompt = null | 'connect' | 'restore';

/**
 * Backup & restore — one screen for everything in the app.
 *
 * One account backs up notes, money and health records together. Notes and money go up by
 * themselves a moment after every change; health records are encrypted on the phone first, so
 * turning them on and restoring them ask for the password once more. Restoring notes and money is
 * signing in on the new phone: they come back by themselves.
 */
export default function BackupScreen() {
  const { c } = useTheme();
  const router = useRouter();

  const notes = useSync();
  const money = useMoneySync();
  const health = useHealthBackup();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [backingUp, setBackingUp] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [prompt, setPrompt] = useState<Prompt>(null);
  const [promptBusy, setPromptBusy] = useState<string | null>(null);

  const signedIn = notes.email !== null;
  const account = notes.email;
  const waiting = notes.pending + money.pending + (health.connected && health.dirty ? 1 : 0);
  const syncing = backingUp || notes.state === 'syncing' || money.state === 'syncing';
  const lastAny = newest(notes.lastAt, money.lastAt, health.connected ? health.lastAt : null);
  const errors = [notes.error, money.error].filter((e): e is string => !!e);

  async function signIn() {
    const address = email.trim();
    if (!address || password.length === 0 || busy) return;
    setBusy(true);
    setProblem(null);
    setNotice(null);
    try {
      const auth = getSupabase().auth;
      const attempt = await auth.signInWithPassword({ email: address, password });
      if (attempt.error) {
        // No account yet is the ordinary case the first time.
        const created = await auth.signUp({ email: address, password });
        if (created.error) throw new Error(created.error.message);
        if (!created.data.session) {
          setNotice('Check your email to confirm the address, then sign in again.');
          return;
        }
      }
      const typed = password;
      setPassword('');
      logOk('Signed in for backup', address);
      await Promise.all([notes.syncNow(), money.syncNow()]);
      // The same sign-in turns health backup on, so there is one account to remember.
      try {
        const { hasBackup } = await health.connect(address, typed);
        if (hasBackup) {
          setNotice('Your health records have a backup on this account. If this is a new phone, restore them below.');
        }
        logOk('Health backup connected');
      } catch (err) {
        logFail('Health backup not connected', healthReason(err));
      }
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      logFail('Could not sign in', reason);
      setProblem(reason);
    } finally {
      setBusy(false);
    }
  }

  /** One button for everything: notes and money, then health records. */
  async function backUpEverything() {
    if (syncing) return;
    setBackingUp(true);
    setProblem(null);
    setNotice(null);
    try {
      await Promise.all([notes.syncNow(), money.syncNow()]);
      if (health.connected) {
        try {
          await backUpHealth();
        } catch (err) {
          const reason = healthReason(err);
          logFail('Health backup failed', reason);
          setProblem(`Health records: ${reason}`);
        }
      }
      await health.refresh();
    } finally {
      setBackingUp(false);
    }
  }

  async function turnOnHealth(pw: string) {
    if (!account) return;
    setPromptBusy('Turning on…');
    setProblem(null);
    try {
      const { hasBackup } = await health.connect(account, pw);
      setPrompt(null);
      setNotice(
        hasBackup
          ? 'Health backup is on. A copy already exists on this account; restore it below if this is a new phone.'
          : 'Health backup is on, and your health records are backed up.',
      );
    } catch (err) {
      setProblem(healthReason(err));
    } finally {
      setPromptBusy(null);
    }
  }

  function restoreHealth(pw: string) {
    if (!account) return;
    Alert.alert(
      'Replace the health records on this phone?',
      'The visits, medicines and papers on this phone are replaced by the copy in your account. Notes and money are not touched.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Restore',
          style: 'destructive',
          onPress: () =>
            void (async () => {
              setProblem(null);
              try {
                await health.restore(account, pw, setPromptBusy);
                setPrompt(null);
                setNotice('Health records restored.');
              } catch (err) {
                setProblem(healthReason(err));
              } finally {
                setPromptBusy(null);
              }
            })(),
        },
      ],
    );
  }

  async function signOut() {
    Alert.alert('Sign out of backup?', 'Your data stays on this phone. New changes wait here until you sign in again.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign out',
        style: 'destructive',
        onPress: () =>
          void (async () => {
            setBusy(true);
            try {
              await getSupabase().auth.signOut();
              logOk('Signed out of backup');
              await Promise.all([notes.refreshStatus(), money.refreshStatus()]);
            } finally {
              setBusy(false);
            }
          })(),
      },
    ]);
  }

  async function exportExpenses() {
    try {
      const n = await exportCsv();
      if (n === 0) showDialog({ title: 'Nothing to export', message: 'Add some expenses first.' });
    } catch (e) {
      showDialog({ title: 'Export failed', message: String(e instanceof Error ? e.message : e) });
    }
  }

  const areaLine = (lastAt: string | null, pending: number) =>
    pending > 0
      ? `${pending} ${pending === 1 ? 'change' : 'changes'} waiting`
      : lastAt
        ? `Backed up ${when(lastAt)}`
        : 'Not backed up yet';

  const healthLine =
    health.connected === null
      ? 'Checking…'
      : !health.connected
        ? 'Off — tap to turn on'
        : health.dirty
          ? 'Changes waiting'
          : health.lastAt
            ? `Backed up ${when(health.lastAt)} · encrypted`
            : 'On, not backed up yet';

  return (
    <Screen>
      <TopBar title="Backup & restore" subtitle="Notes, money and health records" onBack={() => router.back()} />
      <KeyboardLift style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={{ padding: 20, paddingTop: 18, paddingBottom: 48, gap: 16 }}
          keyboardShouldPersistTaps="handled"
        >
          {/* ---- Where things stand ---------------------------------------------------- */}
          {!isConfigured() ? (
            <StatusCard icon="phone-portrait-outline" tone={c.warn} title="Stored on this phone only">
              <T size={14} sub style={{ lineHeight: 20 }}>
                No backup service is set up in this build. Use the copies below to keep your data safe.
              </T>
            </StatusCard>
          ) : !signedIn ? (
            <StatusCard icon="cloud-offline-outline" tone={c.warn} title="Not backed up">
              <T size={14} sub style={{ lineHeight: 20 }}>
                Sign in once and your notes, money and health records are copied to your account. The
                same email and password bring everything back on a new phone.
              </T>
            </StatusCard>
          ) : (
            <StatusCard
              icon={waiting === 0 ? 'cloud-done-outline' : 'cloud-upload-outline'}
              tone={waiting === 0 ? c.good : c.accent}
              busy={syncing}
              title={syncing ? 'Backing up…' : waiting === 0 ? 'Everything is backed up' : `${waiting} ${waiting === 1 ? 'change' : 'changes'} waiting`}
            >
              <T size={14} sub style={{ lineHeight: 20 }}>
                {lastAny ? `Last backup ${when(lastAny)}. ` : ''}Changes go up by themselves a moment after you make them.
              </T>
            </StatusCard>
          )}

          {/* ---- Sign in ---------------------------------------------------------------- */}
          {isConfigured() && !signedIn ? (
            <View>
              <Field
                label="Email"
                value={email}
                onChangeText={setEmail}
                placeholder="you@example.com"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                textContentType="emailAddress"
              />
              <Field
                label="Password"
                value={password}
                onChangeText={setPassword}
                placeholder="Password"
                autoCapitalize="none"
                autoCorrect={false}
                secureTextEntry
              />
              <Button title={busy ? 'One moment…' : 'Sign in'} icon="log-in-outline" onPress={() => void signIn()} disabled={busy} />
              <T size={13} sub style={{ marginTop: 10, lineHeight: 18 }}>
                First time? The same button makes your account.
              </T>
            </View>
          ) : null}

          {notice ? <T size={14} sub style={{ lineHeight: 20 }}>{notice}</T> : null}
          {problem ? <T size={14} style={{ color: c.danger, lineHeight: 20 }}>{problem}</T> : null}
          {errors.map((e) => (
            <T key={e} size={14} style={{ color: c.danger, lineHeight: 20 }}>{e}</T>
          ))}

          {/* ---- What is backed up ---------------------------------------------------------- */}
          {signedIn ? (
            <>
              <GroupLabel>What is backed up</GroupLabel>
              <ListCard>
                <ListRow
                  icon="document-text-outline"
                  label="Notes & reminders"
                  sub={areaLine(notes.lastAt, notes.pending)}
                  right={<StateMark state={notes.pending > 0 ? 'waiting' : notes.lastAt ? 'done' : 'off'} />}
                />
                <ListRow
                  icon="wallet-outline"
                  label="Money"
                  sub={areaLine(money.lastAt, money.pending)}
                  right={<StateMark state={money.pending > 0 ? 'waiting' : money.lastAt ? 'done' : 'off'} />}
                />
                <ListRow
                  icon="medkit-outline"
                  label="Health records"
                  sub={healthLine}
                  last={prompt !== 'connect'}
                  onPress={health.connected === false && prompt === null ? () => setPrompt('connect') : undefined}
                  right={<StateMark state={!health.connected ? 'off' : health.dirty ? 'waiting' : health.lastAt ? 'done' : 'off'} />}
                />
                {prompt === 'connect' ? (
                  <PasswordPrompt
                    hint="Enter your backup password. It also locks your health records, so only you can open the copy."
                    actionLabel="Turn on"
                    busyLabel={promptBusy}
                    onSubmit={(pw) => void turnOnHealth(pw)}
                    onCancel={() => setPrompt(null)}
                  />
                ) : null}
              </ListCard>

              <Button
                title={syncing ? 'Backing up…' : 'Back up now'}
                icon="cloud-upload-outline"
                onPress={() => void backUpEverything()}
                disabled={syncing || busy}
              />
            </>
          ) : null}

          {/* ---- Restore ---------------------------------------------------------------- */}
          <GroupLabel>Restore</GroupLabel>
          <ListCard>
            <ListRow
              icon="refresh-outline"
              label="Notes & money"
              sub="Come back by themselves when you sign in on a new phone"
            />
            {signedIn ? (
              <ListRow
                icon="cloud-download-outline"
                label="Health records from your account"
                sub={health.connected ? 'Replaces the health records on this phone' : 'Turn health backup on first'}
                onPress={health.connected && prompt === null ? () => setPrompt('restore') : undefined}
                last={prompt !== 'restore'}
              />
            ) : null}
            {prompt === 'restore' ? (
              <PasswordPrompt
                hint="Enter your backup password to open the copy in your account."
                actionLabel="Restore"
                busyLabel={promptBusy}
                destructive
                onSubmit={(pw) => restoreHealth(pw)}
                onCancel={() => setPrompt(null)}
              />
            ) : null}
            <ListRow
              icon="folder-open-outline"
              label="Health records from a file"
              sub="A backup file made earlier, or from the old CareVault app"
              onPress={() => router.push('/carevault/backup' as never)}
              last
            />
          </ListCard>

          {/* ---- Copies on this phone ---------------------------------------------------------- */}
          <GroupLabel>Copies you keep yourself</GroupLabel>
          <ListCard>
            <ListRow
              icon="lock-closed-outline"
              label="Save health records as a file"
              sub={health.fileAt ? `Last saved ${when(health.fileAt)}` : 'Encrypted with a password you choose'}
              onPress={() => router.push('/carevault/backup' as never)}
            />
            <ListRow
              icon="download-outline"
              label="Export expenses (CSV)"
              sub="A spreadsheet of every expense"
              onPress={() => void exportExpenses()}
              last
            />
          </ListCard>

          {/* ---- Account ---------------------------------------------------------------- */}
          {signedIn ? (
            <>
              <GroupLabel>Account</GroupLabel>
              <ListCard>
                <ListRow
                  icon="person-circle-outline"
                  label="Signed in as"
                  right={<T size={15} sub numberOfLines={1} style={{ flexShrink: 1, maxWidth: '60%' }}>{account}</T>}
                />
                <ListRow
                  icon="log-out-outline"
                  iconColor={c.danger}
                  label="Sign out"
                  onPress={() => void signOut()}
                  chevron={false}
                  last
                />
              </ListCard>
            </>
          ) : null}
        </ScrollView>
      </KeyboardLift>
    </Screen>
  );
}
