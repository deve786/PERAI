import { useState } from 'react';
import { View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { Button, Input } from '@cv/components/ui';

import { isValidEmail, MIN_PASSWORD } from '../crypto';
import { CloudError } from '../service';
import { CLOUD_MESSAGES } from '../messages';

interface Props {
  submitLabel: string;
  /** Ask the password twice (creating an account). */
  confirm?: boolean;
  busyText?: string | null;
  onSubmit: (email: string, password: string) => Promise<void>;
}

/** Email + password fields with the checks a person can fix before anything is sent. */
export function CredentialsForm({ submitLabel, confirm, busyText, onSubmit }: Props) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const go = async () => {
    setError(null);
    if (!isValidEmail(email)) return setError('Enter a valid email address.');
    if (password.length < MIN_PASSWORD)
      return setError(`Use at least ${MIN_PASSWORD} characters for the password.`);
    if (confirm && password !== again) return setError('The two passwords are not the same.');
    setBusy(true);
    try {
      await onSubmit(email, password);
    } catch (e) {
      setError(CLOUD_MESSAGES[e instanceof CloudError ? e.code : 'server']);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View className="gap-3">
      <Input
        label="Email"
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        value={email}
        onChangeText={setEmail}
        editable={!busy}
      />
      <Input
        label="Password"
        secureTextEntry
        autoCapitalize="none"
        autoComplete={confirm ? 'new-password' : 'current-password'}
        value={password}
        onChangeText={setPassword}
        editable={!busy}
      />
      {confirm ? (
        <Input
          label="Repeat password"
          secureTextEntry
          autoCapitalize="none"
          value={again}
          onChangeText={setAgain}
          editable={!busy}
        />
      ) : null}
      {error ? <Text className="text-base text-red-600 dark:text-red-400">{error}</Text> : null}
      {busyText ? (
        <Text className="text-base text-neutral-600 dark:text-neutral-400">{busyText}</Text>
      ) : null}
      <Button title={submitLabel} fullWidth loading={busy} onPress={() => void go()} />
    </View>
  );
}
