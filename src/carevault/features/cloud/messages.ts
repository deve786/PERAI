import type { CloudErrorCode } from './service';

export const CLOUD_MESSAGES: Record<CloudErrorCode, string> = {
  not_configured: 'Cloud backup is not set up in this build.',
  offline: 'You are offline. Connect to the internet and try again.',
  unauthorized: 'Could not connect. Try again.',
  account_required: 'Sign in to your cloud backup account first.',
  bad_credentials: 'The email or password is not right.',
  email_taken: 'An account with this email already exists. Sign in instead.',
  weak_password: 'Choose a longer password (at least 8 characters).',
  too_large: 'The backup is too large for cloud backup.',
  server: 'Something went wrong. Try again.',
  no_backup: 'No backup was found for this account.',
  wrong_key: 'The email or password is not right.',
};
