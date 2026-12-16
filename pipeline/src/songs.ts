import { readFileSync } from 'node:fs';
import { SONG_ID } from '../../app/src/pack.ts';
import { parseCsv } from './csv.ts';
import { normalise } from './text.ts';

export const SONG_COLUMNS = ['id', 'artist', 'title', 'year_override', 'itunes_track_id_override', 'clip_start', 'notes'];

export interface Song {
  id: string;
  artist: string;
  title: string;
  yearOverride?: number;
  trackIdOverride?: number;
  clipStart?: number;
}

/** Reads songs.csv and reports every problem at once, so it can be fixed in one edit. */
export function parseSongs(text: string, now = new Date()): Song[] {
  const { header, rows } = parseCsv(text);
  const missing = SONG_COLUMNS.filter((c) => !header.includes(c));
  if (missing.length) throw new Error(`songs.csv is missing columns: ${missing.join(', ')}`);

  const problems: string[] = [];
  const ids = new Set<string>();
  const names = new Map<string, string>();
  const songs = rows.map((r) => {
    // Spreadsheet apps turn 001 into 1.
    const id = r.id!.padStart(3, '0');
    const at = `song ${r.id || '(no id)'}`;
    if (!SONG_ID.test(id) || id === '000') problems.push(`${at}: id must be three digits, from 001`);
    if (ids.has(id)) problems.push(`${at}: id is used twice`);
    ids.add(id);
    if (!r.artist || !r.title) problems.push(`${at}: artist and title are required`);
    const key = songKey(r.artist!, r.title!);
    if (names.has(key)) problems.push(`${at}: same song as ${names.get(key)}`);
    names.set(key, id);

    const num = (col: string, ok: (n: number) => boolean, hint: string) => {
      const raw = r[col]!;
      if (raw === '') return undefined;
      const n = Number(raw);
      if (ok(n)) return n;
      problems.push(`${at}: ${col} "${raw}" ${hint}`);
      return undefined;
    };
    const thisYear = now.getFullYear();
    return {
      id,
      artist: r.artist!,
      title: r.title!,
      yearOverride: num('year_override', (n) => Number.isInteger(n) && n >= 1900 && n <= thisYear, `must be a year from 1900 to ${thisYear}`),
      trackIdOverride: num('itunes_track_id_override', (n) => Number.isInteger(n) && n > 0, 'must be a number'),
      clipStart: num('clip_start', (n) => Number.isFinite(n) && n >= 0, 'must be seconds, 0 or more'),
    };
  });
  if (problems.length) throw new Error(`songs.csv has problems:\n  ${problems.join('\n  ')}`);
  return songs;
}

export const loadSongs = (path: string) => parseSongs(readFileSync(path, 'utf8'));

export const songKey = (artist: string, title: string) => `${normalise(artist)}|${normalise(title)}`;
