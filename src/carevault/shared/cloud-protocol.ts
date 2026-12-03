import { z } from 'zod';

/**
 * Object names inside one account's backup folder (`<user id>/…`). The server never sees file names:
 * they are keyed hashes. `key.enc` is the data key wrapped with a key derived from the password.
 */
export const OBJECT_NAME_RE = /^(?:key\.enc|manifest\.enc|db\.enc|f\/[0-9a-f]{64}\.enc)$/;
export const MAX_NAMES_PER_CALL = 100;
/** Total encrypted bytes allowed per backup. */
export const MAX_BACKUP_BYTES = 400 * 1024 * 1024;

const names = z.array(z.string().regex(OBJECT_NAME_RE)).min(1).max(MAX_NAMES_PER_CALL);

export const cloudRequestSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('sign_put'),
    names,
    total_bytes: z.number().int().nonnegative().max(MAX_BACKUP_BYTES),
  }),
  z.object({ action: z.literal('sign_get'), names }),
  z.object({ action: z.literal('list') }),
  z.object({ action: z.literal('delete_all') }),
]);
export type CloudRequest = z.infer<typeof cloudRequestSchema>;
