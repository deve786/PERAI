import { normalizeChoice } from '@shared/models';
import type { ParseRequest } from '@shared/schemas';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { format } from 'date-fns';

import type { Db } from '@cv/db/client';
import { aiJobs, documents, hospitals, doctors, profiles, visits } from '@cv/db/schema';
import { fileFromRelative } from '@cv/lib/files';
import { isOnline } from '@cv/lib/network';
import { nowIso } from '@cv/lib/ids';

import { getSetting } from '../settings/queries';
import { AiError, parseDocument } from './apiClient';
import { aiBackendConfigured } from './config';
import { afterFailure, hintFor, isDue } from './jobPlan';
import { redactForAI } from './redact';
import { getAccessToken } from './session';
import { useAiRunState } from './runState';

const MAX_IMAGE_BYTES = 1_900_000;

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

function imageBase64(relativePath: string, mime: string): string | null {
  if (!mime.startsWith('image/')) return null;
  try {
    const bytes = fileFromRelative(relativePath).bytesSync();
    return bytes.length <= MAX_IMAGE_BYTES ? toBase64(bytes) : null;
  } catch {
    return null;
  }
}

async function buildRequest(db: Db, documentId: string): Promise<ParseRequest | null> {
  const row = await db
    .select({ doc: documents, profile: profiles })
    .from(documents)
    .innerJoin(visits, eq(visits.id, documents.visitId))
    .innerJoin(profiles, eq(profiles.id, visits.profileId))
    .where(eq(documents.id, documentId))
    .get();
  if (!row) return null;
  const sendImages = (await getSetting(db, 'ai_send_images')) === 'true';
  const provider = await getSetting(db, 'ai_provider');
  const model = await getSetting(db, 'ai_model');
  // A saved model that was renamed or retired falls back to the default.
  const choice = normalizeChoice(provider, model);
  const text = redactForAI(row.doc.ocrText ?? '', row.profile);
  const image = sendImages ? imageBase64(row.doc.filePath, row.doc.mimeType) : null;
  if (!text.trim() && !image) return null;
  const [hs, ds] = await Promise.all([
    db
      .select({ name: hospitals.name })
      .from(hospitals)
      .where(isNull(hospitals.deletedAt))
      .limit(200),
    db.select({ name: doctors.name }).from(doctors).where(isNull(doctors.deletedAt)).limit(200),
  ]);
  return {
    doc_type_hint: hintFor(row.doc.type),
    ocr_text: text.slice(0, 20_000),
    image_base64: image,
    locale: 'en-IN',
    today: format(new Date(), 'yyyy-MM-dd'),
    provider: choice.provider,
    model: choice.model,
    known_hospitals: hs.map((h) => h.name),
    known_doctors: ds.map((d) => d.name),
  };
}

let running = false;

/**
 * Processes due jobs one at a time while the app is open and online. Safe to call often.
 * Results stay in `ai_jobs.result_json` until the user confirms them on the review screen.
 */
export async function processPendingJobs(db: Db): Promise<void> {
  if (running || !aiBackendConfigured()) return;
  if ((await getSetting(db, 'ai_enabled')) !== 'true') return;
  if (!(await isOnline())) return;
  running = true;
  try {
    for (;;) {
      const pending = await db
        .select()
        .from(aiJobs)
        .where(and(eq(aiJobs.status, 'pending'), isNull(aiJobs.deletedAt)))
        .orderBy(asc(aiJobs.createdAt));
      const job = pending.find((j) => isDue(j, Date.now()));
      if (!job) return;

      await db
        .update(aiJobs)
        .set({ status: 'processing', updatedAt: nowIso() })
        .where(eq(aiJobs.id, job.id));
      useAiRunState.getState().bump();

      const req = await buildRequest(db, job.documentId);
      if (!req) {
        await db
          .update(aiJobs)
          .set({
            status: 'failed',
            lastError: 'no_text',
            updatedAt: nowIso(),
            finishedAt: nowIso(),
          })
          .where(eq(aiJobs.id, job.id));
        continue;
      }
      try {
        const { result, meta } = await parseDocument(req, { getToken: getAccessToken });
        await db
          .update(aiJobs)
          .set({
            status: 'done',
            resultJson: JSON.stringify(result),
            model: meta ? `${meta.provider}:${meta.model}` : null,
            lastError: null,
            updatedAt: nowIso(),
            finishedAt: nowIso(),
          })
          .where(eq(aiJobs.id, job.id));
      } catch (e) {
        const err = e instanceof AiError ? e : new AiError('server', true);
        const attempts = job.attempts + 1;
        const next = afterFailure(attempts, err.retryable && err.code !== 'daily_limit');
        await db
          .update(aiJobs)
          .set({
            status: next,
            attempts,
            lastError: err.detail ? `${err.code}: ${err.detail}` : err.code,
            updatedAt: nowIso(),
            finishedAt: next === 'failed' ? nowIso() : null,
          })
          .where(eq(aiJobs.id, job.id));
        // Offline / rate-limited: stop for now; the runner will try again later.
        if (err.code === 'offline' || err.code === 'minute_limit' || err.code === 'daily_limit')
          return;
      }
      useAiRunState.getState().bump();
    }
  } finally {
    running = false;
    useAiRunState.getState().bump();
  }
}
