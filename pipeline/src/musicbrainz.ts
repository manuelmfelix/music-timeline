import type { GetJson } from './http.ts';
import type { Song } from './songs.ts';
import { matchArtist, matchTitle, mentionsLive, normalise } from './text.ts';

const PAGE = 100;
const MAX_PAGES = 10;

interface Credit {
  name: string;
  artist?: { id?: string; name: string; aliases?: { name: string }[] };
}
interface Release {
  title: string;
  status?: string;
  date?: string;
  'artist-credit'?: Credit[];
  'release-group'?: { id: string; 'primary-type'?: string; 'secondary-types'?: string[] };
}
export interface Recording {
  id: string;
  title: string;
  disambiguation?: string | null;
  video?: boolean | null;
  'artist-credit'?: Credit[];
  releases?: Release[];
}

export interface YearEvidence {
  year: number;
  release: string;
}

export type YearResult =
  | { year: number; release: string; recordings: number }
  | { problem: string; candidates: YearEvidence[] };

const NOT_ORIGINAL = new Set(['Live', 'Remix', 'DJ-mix', 'Mixtape/Street', 'Demo', 'Interview', 'Audiobook', 'Spokenword']);

function isArtist(wanted: string, credits: Credit[] = []): boolean {
  const first = credits[0];
  if (!first) return false;
  const full = credits.map((c) => c.name).join(' & ');
  if (matchArtist(wanted, full) || matchArtist(wanted, first.name)) return true;
  const names = [first.artist?.name, ...(first.artist?.aliases ?? []).map((a) => a.name)];
  return names.some((n) => n && normalise(n) === normalise(wanted));
}

/**
 * The year the song first came out, from all its recordings.
 *
 * An entry on the artist's own album, single or soundtrack is trusted. Compilations are
 * often misdated, so a compilation never sets the year: if one claims to be older than the
 * artist's own releases, or is all there is, the song is reported instead of guessed.
 */
export function earliestYear(song: Pick<Song, 'artist' | 'title'>, recordings: Recording[]): YearResult {
  const own: YearEvidence[] = [];
  const compiled: YearEvidence[] = [];
  let used = 0;
  for (const rec of recordings) {
    const version = matchTitle(song.title, rec.title);
    if (!version || version === 'other' || rec.video || !isArtist(song.artist, rec['artist-credit'])) continue;
    // Only live recordings can be older than the original. Mixes and edits ("US version") cannot,
    // and the original itself is often labelled as one.
    if (mentionsLive(rec.disambiguation ?? '')) continue;
    let counted = false;
    for (const rel of rec.releases ?? []) {
      const year = Number(rel.date?.slice(0, 4));
      const group = rel['release-group'];
      const types = group?.['secondary-types'] ?? [];
      if (!year || rel.status !== 'Official' || types.some((t) => NOT_ORIGINAL.has(t))) continue;
      // Releases credited like the recording carry no credit of their own.
      const byArtist = !rel['artist-credit'] || isArtist(song.artist, rel['artist-credit']);
      const trusted = types.includes('Soundtrack') || (byArtist && !types.includes('Compilation') && ['Album', 'Single', 'EP'].includes(group?.['primary-type'] ?? ''));
      (trusted ? own : compiled).push({ year, release: `${rel.title} (${rel.date})` });
      counted = true;
    }
    if (counted) used++;
  }
  const first = (list: YearEvidence[]) => [...list].sort((a, b) => a.year - b.year)[0];
  const a = first(own);
  const b = first(compiled);
  if (a && (!b || b.year >= a.year)) return { ...a, recordings: used };
  if (a && b) return { problem: `artist's own releases say ${a.year}, but a compilation says ${b.year}`, candidates: [a, b] };
  if (b) return { problem: `only compilations found, the oldest from ${b.year}`, candidates: [b] };
  return { problem: 'no dated official release found', candidates: [] };
}

const phrase = (s: string) => `"${s.replace(/["\\]/g, '\\$&')}"`;

export async function lookUpYear(song: Song, get: GetJson, refresh = false): Promise<YearResult> {
  const query = `recording:${phrase(song.title)} AND artist:${phrase(song.artist)} AND status:official`;
  const recordings: Recording[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const params = new URLSearchParams({ query, fmt: 'json', limit: String(PAGE), offset: String(page * PAGE) });
    const body = (await get(`https://musicbrainz.org/ws/2/recording?${params}`, { refresh })) as { count: number; recordings: Recording[] };
    recordings.push(...body.recordings);
    if (body.recordings.length === 0 || recordings.length >= body.count) return earliestYear(song, recordings);
  }
  // Too many to read them all, so the oldest one could be missing.
  const result = earliestYear(song, recordings);
  if ('problem' in result) return result;
  return { problem: `more than ${MAX_PAGES * PAGE} recordings, oldest seen is ${result.year}`, candidates: [result] };
}
