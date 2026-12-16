import { unzipSync } from 'fflate';
import { SONG_ID, type Manifest, type ManifestFile } from './pack.ts';

/** A problem with the chosen file. The message is shown to the user as it is. */
export class PackError extends Error {}

const NOT_A_PACK = 'This file is not an audio pack. Choose audio-pack.zip.';
const COPY_AGAIN = 'Copy audio-pack.zip to this phone again.';

function isManifestFile(value: unknown): value is ManifestFile {
  const f = value as ManifestFile | null;
  return (
    typeof f === 'object' && f !== null &&
    typeof f.id === 'string' && SONG_ID.test(f.id) &&
    Number.isInteger(f.bytes) && f.bytes > 0 &&
    typeof f.sha256 === 'string' && /^[0-9a-f]{64}$/.test(f.sha256)
  );
}

export function parseManifest(text: string): Manifest {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new PackError(NOT_A_PACK);
  }
  const m = value as Manifest | null;
  const valid =
    typeof m === 'object' && m !== null &&
    typeof m.version === 'string' && m.version !== '' &&
    typeof m.generatedAt === 'string' &&
    Array.isArray(m.files) && m.files.length > 0 && m.files.every(isManifestFile) &&
    new Set(m.files.map((f) => f.id)).size === m.files.length;
  if (!valid) throw new PackError(NOT_A_PACK);
  return m;
}

const hex = (buffer: ArrayBuffer) => [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');

/** An opened `audio-pack.zip`. Clips are read one at a time, so a large pack is never held in memory twice. */
export class AudioPack {
  readonly manifest: Manifest;

  constructor(private readonly zip: Uint8Array) {
    const names = new Set<string>();
    try {
      unzipSync(zip, { filter: (f) => (names.add(f.name), false) });
    } catch {
      throw new PackError(NOT_A_PACK);
    }
    const manifest = this.read('manifest.json');
    if (!manifest) throw new PackError(NOT_A_PACK);
    this.manifest = parseManifest(new TextDecoder().decode(manifest));

    const wanted = this.manifest.files;
    const found = wanted.filter((f) => names.has(`${f.id}.m4a`)).length;
    if (found < wanted.length) {
      throw new PackError(`This audio pack is incomplete: ${found} of ${wanted.length} songs. ${COPY_AGAIN}`);
    }
    const clips = [...names].filter((n) => n.endsWith('.m4a')).length;
    if (clips > wanted.length) throw new PackError(`This audio pack has ${clips - wanted.length} unexpected songs. ${COPY_AGAIN}`);
  }

  /** One clip, checked against the manifest. */
  async clip(file: ManifestFile): Promise<ArrayBuffer> {
    const data = this.read(`${file.id}.m4a`);
    if (data?.byteLength === file.bytes) {
      const clip = data.slice().buffer;
      if (hex(await crypto.subtle.digest('SHA-256', clip)) === file.sha256) return clip;
    }
    throw new PackError(`Song ${file.id} is damaged in this audio pack. ${COPY_AGAIN}`);
  }

  private read(name: string): Uint8Array | undefined {
    try {
      return unzipSync(this.zip, { filter: (f) => f.name === name })[name];
    } catch {
      return undefined;
    }
  }
}
