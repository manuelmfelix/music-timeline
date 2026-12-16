import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync } from 'node:fs';
import { join, parse } from 'node:path';
import { promisify } from 'node:util';
import { fetchOk, writeFileAtomic } from './http.ts';
import type { Lock } from './lock.ts';
import type { Paths } from './paths.ts';
import type { Song } from './songs.ts';

const run = promisify(execFile);

export const CLIP_SECONDS = 30;
const FADE_SECONDS = 2;
/** Shorter than this is a wrong or broken file, not a clip. */
const MIN_SECONDS = 15;
const LOUDNESS = 'loudnorm=I=-16:TP=-1.5:LRA=11';
/** Part of every cache key: change it when the encode changes, so all clips are redone. */
const ENCODE_VERSION = `v1 ${LOUDNESS} fade${FADE_SECONDS} aac64k mono 44100`;

export interface Measured {
  input_i: string;
  input_tp: string;
  input_lra: string;
  input_thresh: string;
  target_offset: string;
}

export interface Source {
  file: string;
  start: number;
}

export function findManualAudio(dir: string, id: string): string | undefined {
  if (!existsSync(dir)) return undefined;
  const found = readdirSync(dir).filter((f) => parse(f).name === id);
  if (found.length > 1) throw new Error(`Song ${id} has ${found.length} manual audio files: ${found.join(', ')}. Keep one.`);
  return found[0] && join(dir, found[0]);
}

const inputArgs = (s: Source) => ['-ss', String(s.start), '-t', String(CLIP_SECONDS), '-i', s.file, '-map', '0:a:0'];

export function measureArgs(source: Source): string[] {
  return ['-hide_banner', '-nostats', ...inputArgs(source), '-af', `aformat=channel_layouts=mono,${LOUDNESS}:print_format=json`, '-f', 'null', '-'];
}

export function encodeArgs(source: Source, seconds: number, m: Measured, out: string): string[] {
  const measured = `measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`;
  const fadeStart = Math.round((seconds - FADE_SECONDS) * 1000) / 1000;
  return [
    '-hide_banner', '-loglevel', 'error', '-y',
    ...inputArgs(source),
    // Tags would put the title on the phone's lock screen.
    '-map_metadata', '-1', '-map_chapters', '-1',
    '-af', `aformat=channel_layouts=mono,${LOUDNESS}:${measured},afade=t=out:st=${fadeStart}:d=${FADE_SECONDS}`,
    '-c:a', 'aac', '-b:a', '64k', '-ar', '44100', '-ac', '1',
    '-fflags', '+bitexact', '-flags:a', '+bitexact', '-movflags', '+faststart', '-f', 'mp4', out,
  ];
}

async function secondsOf(file: string): Promise<number> {
  const { stdout } = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]);
  return Number(stdout);
}

async function encode(source: Source, out: string): Promise<void> {
  const seconds = Math.min(CLIP_SECONDS, (await secondsOf(source.file)) - source.start);
  if (!(seconds >= MIN_SECONDS)) throw new Error(`only ${Math.max(0, seconds || 0).toFixed(1)}s of audio from second ${source.start}`);
  const { stderr } = await run('ffmpeg', measureArgs(source));
  const measured = JSON.parse(stderr.slice(stderr.lastIndexOf('{'), stderr.lastIndexOf('}') + 1)) as Measured;
  if (!Number.isFinite(Number(measured.input_i))) throw new Error('the clip is silent');
  await run('ffmpeg', encodeArgs(source, seconds, measured, `${out}.tmp`));
  renameSync(`${out}.tmp`, out);
}

const sha = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex');

/** Identifies what a finished clip was made from, so `pack` can tell when it is out of date. */
export function sourceKey(song: Song, lock: Lock, paths: Paths): string | undefined {
  const manual = findManualAudio(paths.manualAudio, song.id);
  if (manual) return sha(`${ENCODE_VERSION}|manual|${sha(readFileSync(manual))}|${song.clipStart ?? 0}`);
  const itunes = lock.songs[song.id]?.itunes;
  return itunes && 'track' in itunes && itunes.track.previewUrl ? sha(`${ENCODE_VERSION}|${itunes.track.previewUrl}`) : undefined;
}

export const clipPath = (paths: Paths, id: string) => join(paths.audioOut, `${id}.m4a`);
const keyPath = (paths: Paths, id: string) => join(paths.audioOut, `${id}.key`);

export function isClipCurrent(song: Song, lock: Lock, paths: Paths): boolean {
  const key = sourceKey(song, lock, paths);
  const file = keyPath(paths, song.id);
  return key !== undefined && existsSync(clipPath(paths, song.id)) && existsSync(file) && readFileSync(file, 'utf8') === key;
}

/** Makes the clip for one song, unless it is already up to date. */
export async function makeClip(song: Song, lock: Lock, paths: Paths): Promise<'made' | 'current' | 'no source'> {
  const key = sourceKey(song, lock, paths);
  if (!key) return 'no source';
  if (isClipCurrent(song, lock, paths)) return 'current';
  mkdirSync(paths.audioOut, { recursive: true });
  const manual = findManualAudio(paths.manualAudio, song.id);
  let source: Source;
  if (manual) source = { file: manual, start: song.clipStart ?? 0 };
  else {
    const itunes = lock.songs[song.id]!.itunes as { track: { previewUrl: string } };
    const file = join(paths.previews, `${sha(itunes.track.previewUrl).slice(0, 32)}.m4a`);
    if (!existsSync(file)) writeFileAtomic(file, new Uint8Array(await (await fetchOk(itunes.track.previewUrl)).arrayBuffer()));
    source = { file, start: 0 };
  }
  await encode(source, clipPath(paths, song.id));
  writeFileAtomic(keyPath(paths, song.id), key);
  return 'made';
}
