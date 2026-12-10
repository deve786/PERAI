import { Redirect } from 'expo-router';

/** Money's backup is part of the one Backup & restore screen now. */
export default function ExpenseBackupRedirect() {
  return <Redirect href="/account" />;
}
