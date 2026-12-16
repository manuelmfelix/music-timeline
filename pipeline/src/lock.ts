import { existsSync, readFileSync } from 'node:fs';
import { writeFileAtomic } from './http.ts';
import type { Resolution } from './itunes.ts';
import type { YearResult } from './musicbrainz.ts';
import type { Song } from './songs.ts';

export type Blocker = 'NO_PREVIEW' | 'AMBIGUOUS' | 'NO_YEAR';

export interface Flag {
  code: Blocker | 'YEAR_MISMATCH';
  blocks: boolean;
  detail: string;
  fix: string;
}

export interface LockEntry {
  artist: string;
  title: string;
  year: number | null;
  yearSource: 'override' | 'musicbrainz' | null;
  flags: Flag[];
  /** What the lookup was made for. When the song sheet no longer says this, the result is dropped. */
  itunesFor?: string;
  itunes?: Resolution;
  musicbrainzFor?: string;
  musicbrainz?: YearResult;
}

export interface Lock {
  /** Highest ID ever issued, so the ID of a removed song is never used again. */
  lastId: number;
  songs: Record<string, LockEntry>;
}

export const itunesKey = (s: Song) => (s.trackIdOverride ? `track ${s.trackIdOverride}` : `${s.artist} | ${s.title}`);
export const musicbrainzKey = (s: Song) => `${s.artist} | ${s.title}`;

export function loadLock(path: string): Lock {
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as Lock) : { lastId: 0, songs: {} };
}

export function saveLock(path: string, lock: Lock): void {
  writeFileAtomic(path, JSON.stringify(lock, null, 2) + '\n');
}

export function flagsFor(song: Song, entry: Pick<LockEntry, 'itunes' | 'musicbrainz'>, hasManualAudio: boolean): Flag[] {
  const flags: Flag[] = [];
  const { itunes, musicbrainz } = entry;
  const track = itunes && 'track' in itunes ? itunes.track : undefined;

  if (!hasManualAudio && !track) {
    const problem = itunes && 'problem' in itunes ? itunes : { problem: 'NO_PREVIEW' as const, detail: 'not looked up yet' };
    flags.push({
      code: problem.problem,
      blocks: true,
      detail: problem.detail,
      fix: itunes ? `set itunes_track_id_override, or add data/manual-audio/${song.id}.m4a` : 'run "resolve"',
    });
  }
  if (!song.yearOverride) {
    if (!musicbrainz || 'problem' in musicbrainz) {
      flags.push({
        code: 'NO_YEAR',
        blocks: true,
        detail: musicbrainz?.problem ?? 'not looked up yet',
        fix: musicbrainz ? 'set year_override' : 'run "years"',
      });
    } else if (track?.releaseYear && (track.releaseYear < musicbrainz.year || track.releaseYear > musicbrainz.year + 1)) {
      flags.push({
        code: 'YEAR_MISMATCH',
        blocks: false,
        detail: `MusicBrainz says ${musicbrainz.year} (${musicbrainz.release}), iTunes says ${track.releaseYear} ("${track.trackName}" on "${track.collectionName}")`,
        fix: `listen to ${track.previewUrl} and, if it is not the original, set itunes_track_id_override. Then put the right year in year_override`,
      });
    }
  }
  return flags;
}

/** Brings the lock in line with the song sheet: drops stale lookups and recomputes years and flags. */
export function syncLock(lock: Lock, songs: Song[], hasManualAudio: (id: string) => boolean): Lock {
  const entries = songs.map((song): [string, LockEntry] => {
    const old = lock.songs[song.id];
    const itunes = old?.itunesFor === itunesKey(song) ? old.itunes : undefined;
    const musicbrainz = old?.musicbrainzFor === musicbrainzKey(song) ? old.musicbrainz : undefined;
    const found = musicbrainz && 'year' in musicbrainz ? musicbrainz.year : null;
    return [
      song.id,
      {
        artist: song.artist,
        title: song.title,
        year: song.yearOverride ?? found,
        yearSource: song.yearOverride ? 'override' : found ? 'musicbrainz' : null,
        flags: flagsFor(song, { itunes, musicbrainz }, hasManualAudio(song.id)),
        ...(itunes && { itunesFor: itunesKey(song), itunes }),
        ...(musicbrainz && { musicbrainzFor: musicbrainzKey(song), musicbrainz }),
      },
    ];
  });
  entries.sort(([a], [b]) => a.localeCompare(b));
  return { lastId: Math.max(lock.lastId, ...songs.map((s) => Number(s.id))), songs: Object.fromEntries(entries) };
}

export const blockedSongs = (lock: Lock) => Object.entries(lock.songs).filter(([, e]) => e.flags.some((f) => f.blocks));
