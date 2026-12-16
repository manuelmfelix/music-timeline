import type { GetJson } from './http.ts';
import type { Song } from './songs.ts';
import { isSuspectAlbum, matchArtist, matchTitle, type Version } from './text.ts';

export const STOREFRONTS = ['PT', 'US'] as const;

export interface ItunesTrack {
  trackId: number;
  artistName: string;
  trackName: string;
  collectionName?: string;
  collectionArtistName?: string;
  releaseDate?: string;
  previewUrl?: string;
}

export interface Resolved {
  trackId: number;
  storefront: string;
  previewUrl: string | null;
  artistName: string;
  trackName: string;
  collectionName: string;
  releaseYear: number | null;
  version: Version | 'override';
}

export type Resolution = { track: Resolved } | { problem: 'NO_PREVIEW' | 'AMBIGUOUS'; detail: string };

const yearOf = (date?: string) => (date ? Number(date.slice(0, 4)) || null : null);

const toResolved = (t: ItunesTrack, storefront: string, version: Resolved['version']): Resolved => ({
  trackId: t.trackId,
  storefront,
  previewUrl: t.previewUrl ?? null,
  artistName: t.artistName,
  trackName: t.trackName,
  collectionName: t.collectionName ?? '',
  releaseYear: yearOf(t.releaseDate),
  version,
});

interface Candidate {
  track: ItunesTrack;
  version: Version;
}

/** Tracks that are this song by this artist, each judged as studio, remaster or other. */
export function findCandidates(song: Pick<Song, 'artist' | 'title'>, results: ItunesTrack[]): Candidate[] {
  return results.flatMap((track) => {
    const version = matchArtist(song.artist, track.artistName) ? matchTitle(song.title, track.trackName) : undefined;
    if (!version) return [];
    return [{ track, version: isSuspectAlbum(track.collectionName ?? '') ? ('other' as const) : version }];
  });
}

/**
 * Studio before remaster, then the oldest year, then the artist's own album before a compilation.
 * A year that only one track has (live ones count too) is often a typo in the store, so it comes last.
 * 1 January is the store's placeholder for an unknown day, so a real date wins within the same year.
 */
export function pickTrack(candidates: Candidate[]): Candidate | undefined {
  const compilation = (t: ItunesTrack) => (t.collectionArtistName && t.collectionArtistName !== t.artistName ? 1 : 0);
  const rank = { studio: 0, remaster: 1, other: 2 };
  const usable = candidates.filter((c) => c.version !== 'other' && c.track.previewUrl);
  const years = candidates.map((c) => yearOf(c.track.releaseDate));
  const placeholder = (t: ItunesTrack) => (t.releaseDate?.slice(5, 10) === '01-01' ? 1 : 0);
  const lonely = (t: ItunesTrack) => (years.filter((y) => y !== null && y === yearOf(t.releaseDate)).length > 1 ? 0 : 1);
  return usable
    .sort(
      (a, b) =>
        rank[a.version] - rank[b.version] ||
        lonely(a.track) - lonely(b.track) ||
        (yearOf(a.track.releaseDate) ?? 9999) - (yearOf(b.track.releaseDate) ?? 9999) ||
        compilation(a.track) - compilation(b.track) ||
        placeholder(a.track) - placeholder(b.track),
    )[0];
}

const results = (body: unknown) =>
  ((body as { results?: (ItunesTrack & { kind?: string })[] }).results ?? []).filter((r) => r.kind === 'song');

export async function resolveSong(song: Song, get: GetJson, refresh = false): Promise<Resolution> {
  const seen: Candidate[] = [];
  for (const storefront of STOREFRONTS) {
    if (song.trackIdOverride) {
      const url = `https://itunes.apple.com/lookup?${new URLSearchParams({ id: String(song.trackIdOverride), country: storefront })}`;
      const track = results(await get(url, { refresh }))[0];
      if (track?.previewUrl) return { track: toResolved(track, storefront, 'override') };
      continue;
    }
    const query = { term: `${song.artist} ${song.title}`, country: storefront, media: 'music', entity: 'song', limit: '100' };
    const found = findCandidates(song, results(await get(`https://itunes.apple.com/search?${new URLSearchParams(query)}`, { refresh })));
    const best = pickTrack(found);
    if (best) return { track: toResolved(best.track, storefront, best.version) };
    seen.push(...found);
  }
  const where = STOREFRONTS.join(' or ');
  if (song.trackIdOverride) return { problem: 'NO_PREVIEW', detail: `track ${song.trackIdOverride} has no preview in ${where}` };
  if (seen.some((c) => c.version !== 'other')) return { problem: 'NO_PREVIEW', detail: `found in the store, but without a preview in ${where}` };
  const others = seen.filter((c) => c.track.previewUrl);
  if (others.length === 0) return { problem: 'NO_PREVIEW', detail: `not found in ${where}` };
  const list = others.slice(0, 3).map(({ track: t }) => `${t.trackId} "${t.trackName}" on "${t.collectionName ?? ''}"`);
  return { problem: 'AMBIGUOUS', detail: `only live, re-recorded or other versions: ${list.join('; ')}` };
}
