import { parseResponseSchema, type ParseResponse } from './schemas.ts';

export class InvalidModelOutputError extends Error {
  constructor(public readonly issues: string) {
    super('The model returned data that does not match the schema.');
  }
}

/** One short line per zod issue — safe to send back to the model (contains no document text). */
export function summarizeIssues(raw: unknown): string {
  const r = parseResponseSchema.safeParse(raw);
  if (r.success) return '';
  return r.error.issues
    .slice(0, 8)
    .map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`)
    .join('; ');
}

/**
 * Calls the model, validates the output with zod and, if it is invalid, asks once more with a
 * description of what was wrong ("repair"). Throws InvalidModelOutputError when still invalid.
 */
export async function parseWithRepair(
  callModel: (repairHint: string | null) => Promise<unknown>,
  maxRepairs = 1,
): Promise<ParseResponse> {
  let hint: string | null = null;
  let last = '';
  for (let attempt = 0; attempt <= maxRepairs; attempt++) {
    const raw = await callModel(hint);
    const r = parseResponseSchema.safeParse(raw);
    if (r.success) return r.data;
    last = summarizeIssues(raw);
    hint = last;
  }
  throw new InvalidModelOutputError(last);
}
