import { AudioPack, PackError } from './audio-pack.ts';
import { activatePack, discardUnfinished, saveClip } from './store.ts';

/** Checks and stores every clip. The pack already on the phone stays in use unless all of it succeeds. */
export async function importPack(zip: Uint8Array, onProgress: (done: number, total: number) => void): Promise<void> {
  const pack = new AudioPack(zip);
  const { version, files } = pack.manifest;
  try {
    onProgress(0, files.length);
    for (const [i, file] of files.entries()) {
      await saveClip(version, file.id, await pack.clip(file));
      onProgress(i + 1, files.length);
    }
    await activatePack(version, files.map((f) => f.id));
  } catch (error) {
    await discardUnfinished().catch(() => {});
    throw error;
  }
}

export function importErrorMessage(error: unknown): string {
  if (error instanceof PackError) return error.message;
  if (error instanceof DOMException && error.name === 'QuotaExceededError') {
    return 'There is not enough free space on this phone. Free some space and try again.';
  }
  if (error instanceof DOMException && error.name === 'NotReadableError') {
    return 'The file could not be read. Save it on this phone first, then choose it again.';
  }
  return 'The import did not finish. Try again.';
}
