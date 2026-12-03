import type { DocumentType } from '@cv/db/schema';

export const MAX_ATTEMPTS = 3;

/** Wait before the next try after `attempts` failures (30 s, then 2 min). */
export function backoffMs(attempts: number): number {
  return attempts <= 1 ? 30_000 : 120_000;
}

export function isDue(
  job: { status: string; attempts: number; updatedAt: string },
  nowMs: number,
): boolean {
  if (job.status !== 'pending') return false;
  if (job.attempts === 0) return true;
  return nowMs - new Date(job.updatedAt).getTime() >= backoffMs(job.attempts);
}

/** What happens to a job after a failed attempt. */
export function afterFailure(attempts: number, retryable: boolean): 'pending' | 'failed' {
  return retryable && attempts < MAX_ATTEMPTS ? 'pending' : 'failed';
}

/**
 * Document types read automatically after saving. OP tickets are NOT included: the on-phone
 * reading already fills hospital, doctor, department, OP number, date and fee, so the AI would
 * only repeat that. An OP ticket can still be read on demand with "Read with AI".
 */
export const AUTO_READ_TYPES: readonly DocumentType[] = ['prescription', 'lab_report', 'bill'];

/** Types the model gets a specific hint for (including manual reads of OP tickets). */
const HINT_TYPES: readonly DocumentType[] = ['op_ticket', 'prescription', 'lab_report', 'bill'];

export function hintFor(
  type: DocumentType,
): 'op_ticket' | 'prescription' | 'lab_report' | 'bill' | 'unknown' {
  return (HINT_TYPES as readonly string[]).includes(type)
    ? (type as 'op_ticket' | 'prescription' | 'lab_report' | 'bill')
    : 'unknown';
}

export type ChipState = 'reading' | 'ready' | 'failed' | 'offline' | null;

/** Which status chip a document thumbnail shows. */
export function chipFor(
  job: { status: string } | undefined,
  reviewed: boolean,
  online: boolean,
): ChipState {
  if (!job || job.status === 'cancelled') return null;
  if (job.status === 'done') return reviewed ? null : 'ready';
  if (job.status === 'failed') return 'failed';
  return online ? 'reading' : 'offline';
}

/** Plain-language reason for a failed read, from the stored error text. */
export function friendlyError(lastError: string | null): string {
  const e = (lastError ?? '').toLowerCase();
  if (e.startsWith('no_text'))
    return 'There was no readable text on this paper. Turn on "Send images" in Settings.';
  if (e.startsWith('provider_unavailable'))
    return 'This model is not set up on the server. Pick another model.';
  if (e.startsWith('daily_limit')) return 'You have used today’s 50 reads. Try again tomorrow.';
  if (e.startsWith('minute_limit')) return 'Too many reads at once. Wait a minute and retry.';
  if (/\b(401|403|permission_denied|authentication|api_key|unauthorized)\b/.test(e))
    return 'The AI provider rejected the key (wrong, expired or no access).';
  if (/\b(404|not_found)\b/.test(e)) return 'The AI provider does not know this model name.';
  if (/\b(429|resource_exhausted|rate_limit|overloaded|529)\b/.test(e))
    return 'The AI provider is busy or out of quota or credit.';
  if (/\b(400|invalid_argument|invalid_request)/.test(e))
    return 'The AI provider rejected the request.';
  if (e.startsWith('invalid_response') || e.includes('invalid_model_output'))
    return 'The AI answered in an unexpected format.';
  if (e.startsWith('offline') || e.startsWith('timeout'))
    return 'The connection was too slow or lost.';
  return 'The server could not complete the read.';
}
