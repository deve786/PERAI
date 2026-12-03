import { and, asc, eq, isNull } from 'drizzle-orm';

import type { Db } from '@cv/db/client';
import { voiceNotes } from '@cv/db/schema';
import { fileFromRelative } from '@cv/lib/files';
import { isOnline } from '@cv/lib/network';
import { nowIso } from '@cv/lib/ids';

import { SUPABASE_URL } from '../ai/config';
import { getAccessToken } from '../ai/session';
import { getSetting } from '../settings/queries';
import { updateTranscript } from './queries';

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export type TranscribeOutcome = 'done' | 'retry_later' | 'failed';

/** Classifies a transcription failure: offline / quota / server → try later; bad request → failed. */
export function outcomeFor(status: number | 'network'): TranscribeOutcome {
  if (status === 'network' || status === 429 || status >= 500 || status === 401)
    return 'retry_later';
  return 'failed';
}

let running = false;

/** Uploads pending voice notes one at a time while the app is open and online. Safe to call often. */
export async function processTranscriptions(db: Db): Promise<void> {
  if (running || !SUPABASE_URL) return;
  if (
    (await getSetting(db, 'voice_transcription_enabled')) !== 'true' ||
    (await getSetting(db, 'ai_enabled')) !== 'true'
  )
    return;
  if (!(await isOnline())) return;
  running = true;
  try {
    const pending = await db
      .select()
      .from(voiceNotes)
      .where(and(eq(voiceNotes.transcriptStatus, 'pending'), isNull(voiceNotes.deletedAt)))
      .orderBy(asc(voiceNotes.createdAt));
    for (const n of pending) {
      const token = await getAccessToken();
      if (!token) return;
      let status: number | 'network' = 'network';
      try {
        const audio = toBase64(fileFromRelative(n.filePath).bytesSync());
        const res = await fetch(`${SUPABASE_URL}/functions/v1/transcribe`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
          body: JSON.stringify({
            audio_base64: audio,
            mime_type: 'audio/mp4',
            duration_sec: Math.min(600, n.durationSec),
            language: n.language,
          }),
        });
        status = res.status;
        if (res.ok) {
          const j = (await res.json()) as { transcript?: string };
          await updateTranscript(db, n.id, (j.transcript ?? '').trim());
          continue;
        }
        const j = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
        if (outcomeFor(status) === 'failed') {
          await db
            .update(voiceNotes)
            .set({
              transcriptStatus: 'failed',
              transcriptError: j.message ?? j.error ?? `http ${status}`,
              updatedAt: nowIso(),
            })
            .where(eq(voiceNotes.id, n.id));
          continue;
        }
        await db
          .update(voiceNotes)
          .set({
            transcriptError:
              j.error === 'daily_limit'
                ? 'Daily transcription limit reached'
                : (j.message ?? j.error ?? null),
            updatedAt: nowIso(),
          })
          .where(eq(voiceNotes.id, n.id));
        return; // offline, quota or server trouble: try again later
      } catch {
        return;
      }
    }
  } finally {
    running = false;
  }
}
