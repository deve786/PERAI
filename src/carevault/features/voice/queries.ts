import { File } from 'expo-file-system';
import { and, asc, desc, eq, isNull } from 'drizzle-orm';

import type { Db } from '@cv/db/client';
import { visits, voiceNotes, type VoiceNote } from '@cv/db/schema';
import { fileFromRelative, writeBytes } from '@cv/lib/files';
import { newId, nowIso } from '@cv/lib/ids';
import { todayIso } from '@cv/lib/dates';

import { reindexVisit } from '../search/indexer';
import { getSetting } from '../settings/queries';

/** Copies a finished recording into private storage and records it (queued for transcription if on). */
export async function saveVoiceNote(
  db: Db,
  n: {
    srcUri: string;
    profileId: string;
    visitId: string | null;
    durationSec: number;
    title: string | null;
  },
): Promise<string> {
  const id = newId();
  const rel = `voice/${id}.m4a`;
  const src = new File(n.srcUri);
  writeBytes(rel, src.bytesSync());
  try {
    src.delete();
  } catch {
    // temp file already gone
  }
  const transcribe =
    (await getSetting(db, 'voice_transcription_enabled')) === 'true' &&
    (await getSetting(db, 'ai_enabled')) === 'true';
  const now = nowIso();
  await db.insert(voiceNotes).values({
    id,
    createdAt: now,
    updatedAt: now,
    visitId: n.visitId,
    profileId: n.profileId,
    filePath: rel,
    durationSec: Math.max(1, Math.round(n.durationSec)),
    transcriptStatus: transcribe ? 'pending' : 'none',
    title: n.title,
  });
  return id;
}

export async function listVoiceNotes(db: Db, visitId: string): Promise<VoiceNote[]> {
  return db
    .select()
    .from(voiceNotes)
    .where(and(eq(voiceNotes.visitId, visitId), isNull(voiceNotes.deletedAt)))
    .orderBy(asc(voiceNotes.createdAt));
}

export async function getVoiceNote(db: Db, id: string): Promise<VoiceNote | null> {
  return (await db.select().from(voiceNotes).where(eq(voiceNotes.id, id)).get()) ?? null;
}

export async function updateTranscript(db: Db, id: string, transcript: string): Promise<void> {
  const n = await getVoiceNote(db, id);
  await db
    .update(voiceNotes)
    .set({ transcript, transcriptStatus: 'done', transcriptError: null, updatedAt: nowIso() })
    .where(eq(voiceNotes.id, id));
  if (n?.visitId) await reindexVisit(db, n.visitId);
}

export async function queueTranscription(db: Db, id: string): Promise<void> {
  await db
    .update(voiceNotes)
    .set({ transcriptStatus: 'pending', transcriptError: null, updatedAt: nowIso() })
    .where(eq(voiceNotes.id, id));
}

export async function deleteVoiceNote(db: Db, id: string): Promise<void> {
  const n = await getVoiceNote(db, id);
  const now = nowIso();
  await db.update(voiceNotes).set({ deletedAt: now, updatedAt: now }).where(eq(voiceNotes.id, id));
  if (n) {
    try {
      fileFromRelative(n.filePath).delete();
    } catch {
      // already removed
    }
    if (n.visitId) await reindexVisit(db, n.visitId);
  }
}

/** Today's visit for the profile, or a new draft visit for today ("Record doctor's advice"). */
export async function todaysVisit(
  db: Db,
  profileId: string,
): Promise<{ id: string; created: boolean }> {
  const today = todayIso();
  const v = await db
    .select({ id: visits.id })
    .from(visits)
    .where(
      and(eq(visits.profileId, profileId), eq(visits.visitDate, today), isNull(visits.deletedAt)),
    )
    .orderBy(desc(visits.createdAt))
    .get();
  if (v) return { id: v.id, created: false };
  const id = newId();
  const now = nowIso();
  await db.insert(visits).values({
    id,
    createdAt: now,
    updatedAt: now,
    profileId,
    visitDate: today,
    visitType: 'op',
    notes: 'Created for a voice note',
  });
  await reindexVisit(db, id);
  return { id, created: true };
}
