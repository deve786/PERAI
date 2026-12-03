import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { fileFromRelative, writeBytes } from '@cv/lib/files';
import { newId } from '@cv/lib/ids';

export const MAX_LONG_SIDE = 1600;
export const THUMB_LONG_SIDE = 300;
const JPEG_QUALITY = 0.8;

export interface StoredFile {
  filePath: string;
  thumbnailPath: string | null;
  mimeType: string;
  fileSize: number;
  width: number | null;
  height: number | null;
}

/** Scale factor so the long side fits `max` (never upscales). */
export function fitLongSide(
  width: number,
  height: number,
  max: number,
): { width: number; height: number } {
  const long = Math.max(width, height);
  if (long <= max) return { width, height };
  const scale = max / long;
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

/** Resizes to `max` on the long side and saves as JPEG into the temp cache. */
async function renderJpeg(
  uri: string,
  max: number,
): Promise<{ uri: string; width: number; height: number }> {
  const probe = await ImageManipulator.manipulate(uri).renderAsync();
  const target = fitLongSide(probe.width, probe.height, max);
  const ctx = ImageManipulator.manipulate(uri);
  if (target.width !== probe.width) ctx.resize({ width: target.width, height: target.height });
  const saved = await (
    await ctx.renderAsync()
  ).saveAsync({ format: SaveFormat.JPEG, compress: JPEG_QUALITY });
  return { uri: saved.uri, width: saved.width, height: saved.height };
}

function copyIntoStore(srcUri: string, relativePath: string): number {
  const bytes = new File(srcUri).bytesSync();
  writeBytes(relativePath, bytes);
  return bytes.length;
}

/**
 * Compresses an image (max 1600 px long side, JPEG 0.8), stores it and a ~300 px thumbnail
 * in the app's private directory, and returns the stored metadata.
 */
export async function storeImage(srcUri: string, visitId: string): Promise<StoredFile> {
  const id = newId();
  const main = await renderJpeg(srcUri, MAX_LONG_SIDE);
  const filePath = `documents/${visitId}/${id}.jpg`;
  const fileSize = copyIntoStore(main.uri, filePath);

  const thumb = await renderJpeg(main.uri, THUMB_LONG_SIDE);
  const thumbnailPath = `thumbs/${id}.jpg`;
  copyIntoStore(thumb.uri, thumbnailPath);

  return {
    filePath,
    thumbnailPath,
    mimeType: 'image/jpeg',
    fileSize,
    width: main.width,
    height: main.height,
  };
}

/** Overwrites a stored file with the bytes of a temp file (used after rotating). */
export function writeBytesPublic(relativePath: string, srcUri: string): number {
  return copyIntoStore(srcUri, relativePath);
}

export function storePdf(srcUri: string, visitId: string): StoredFile {
  const filePath = `documents/${visitId}/${newId()}.pdf`;
  const fileSize = copyIntoStore(srcUri, filePath);
  return {
    filePath,
    thumbnailPath: null,
    mimeType: 'application/pdf',
    fileSize,
    width: null,
    height: null,
  };
}

export async function storeDocument(
  srcUri: string,
  mimeType: string,
  visitId: string,
): Promise<StoredFile> {
  return mimeType === 'application/pdf' ? storePdf(srcUri, visitId) : storeImage(srcUri, visitId);
}

/** Best-effort removal of stored files (used on failed saves and orphan cleanup). */
export function removeStoredFiles(paths: (string | null | undefined)[]): void {
  for (const p of paths) {
    if (!p) continue;
    try {
      const f = fileFromRelative(p);
      if (f.exists) f.delete();
    } catch {
      // already gone
    }
  }
}

/** Absolute file:// URI for display (expo-image, viewer, sharing). */
export function uriFor(relativePath: string): string {
  return fileFromRelative(relativePath).uri;
}
