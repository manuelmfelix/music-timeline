import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { zipSync, type Zippable } from 'fflate';
import type { Manifest, SongIndex } from '../../app/src/pack.ts';
import { clipPath, isClipCurrent } from './audio.ts';
import { writeFileAtomic } from './http.ts';
import { blockedSongs, type Lock } from './lock.ts';
import type { Paths } from './paths.ts';
import type { Song } from './songs.ts';

const sha256 = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex');

export function buildManifest(clips: Map<string, Uint8Array>, now: Date): Manifest {
  const files = [...clips].map(([id, data]) => ({ id, bytes: data.byteLength, sha256: sha256(data) }));
  // Date for people, hash so that two packs with different clips never share a version.
  const hash = sha256(files.map((f) => `${f.id}:${f.sha256}`).join('\n')).slice(0, 6);
  return { version: `${now.toISOString().slice(0, 10)}-${hash}`, generatedAt: now.toISOString(), files };
}

export function buildZip(manifest: Manifest, clips: Map<string, Uint8Array>): Uint8Array {
  const entries: Zippable = { 'manifest.json': new TextEncoder().encode(JSON.stringify(manifest, null, 2)) };
  for (const [id, data] of clips) entries[`${id}.m4a`] = data;
  // Audio does not compress, so it is stored as it is.
  return zipSync(entries, { level: 0, mtime: new Date(manifest.generatedAt) });
}

export function buildSongIndex(lock: Lock): SongIndex {
  return Object.fromEntries(
    Object.entries(lock.songs).map(([id, e]) => {
      if (e.year === null) throw new Error(`Song ${id} has no year`);
      return [id, { year: e.year, artist: e.artist, title: e.title }];
    }),
  );
}

export function pack(songs: Song[], lock: Lock, paths: Paths, now = new Date()): Manifest {
  if (songs.length === 0) throw new Error('songs.csv has no songs yet. Run "approve" first.');
  const blocked = blockedSongs(lock);
  if (blocked.length) {
    const lines = blocked.flatMap(([id, e]) => e.flags.filter((f) => f.blocks).map((f) => `  ${id} ${e.artist} - ${e.title}: ${f.code}, ${f.detail}. Fix: ${f.fix}`));
    throw new Error(`Nothing was packed. ${blocked.length} blocked:\n${lines.join('\n')}`);
  }
  const stale = songs.filter((s) => !isClipCurrent(s, lock, paths));
  if (stale.length) throw new Error(`Nothing was packed. Run "audio" first, clips are missing or out of date for: ${stale.map((s) => s.id).join(', ')}`);

  const ids = Object.keys(lock.songs).sort();
  const clips = new Map(ids.map((id) => [id, new Uint8Array(readFileSync(clipPath(paths, id)))]));
  const manifest = buildManifest(clips, now);
  const index = buildSongIndex(lock);
  writeFileAtomic(paths.zip, buildZip(manifest, clips));
  writeFileAtomic(paths.songsJson, JSON.stringify(index, null, 2) + '\n');
  return manifest;
}
