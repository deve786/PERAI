import { Directory, File, FileMode, Paths } from 'expo-file-system';

/**
 * All user files live under the app's private document directory (never the public gallery).
 * DB rows store paths relative to this root so backups restore on another device.
 */
export const FILES_DIR_NAME = 'files';

export function filesRoot(): Directory {
  const dir = new Directory(Paths.document, FILES_DIR_NAME);
  if (!dir.exists) dir.create({ intermediates: true });
  return dir;
}

export function fileFromRelative(relativePath: string): File {
  return new File(filesRoot(), relativePath);
}

export function writeBytes(relativePath: string, bytes: Uint8Array): File {
  const file = fileFromRelative(relativePath);
  if (!file.parentDirectory.exists) file.parentDirectory.create({ intermediates: true });
  if (!file.exists) file.create();
  // File.write() is async; a synchronous handle guarantees the bytes are on disk when we return.
  const handle = file.open(FileMode.Truncate);
  try {
    handle.writeBytesSync(bytes);
  } finally {
    handle.close();
  }
  return file;
}

export function removeFilesRoot(): void {
  const dir = new Directory(Paths.document, FILES_DIR_NAME);
  if (dir.exists) dir.delete();
}
