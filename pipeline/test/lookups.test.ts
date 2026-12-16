import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { GetJson } from '../src/http.ts';
import { resolveSong, type ItunesTrack } from '../src/itunes.ts';
import { earliestYear, lookUpYear, type Recording } from '../src/musicbrainz.ts';

const fixture = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'));
const africa = { id: '001', artist: 'Toto', title: 'Africa' };

const track = (over: Partial<ItunesTrack>) => ({
  kind: 'song', trackId: 1, artistName: 'Toto', trackName: 'Africa', collectionName: 'Toto IV',
  releaseDate: '1982-04-08T08:00:00Z', previewUrl: 'https://example.test/1.m4a', ...over,
});
/** Answers per storefront and records what was asked. */
const store = (answers: Record<string, unknown[]>) => {
  const asked: string[] = [];
  const get: GetJson = async (url) => {
    const country = new URL(url).searchParams.get('country')!;
    asked.push(country);
    return { results: answers[country] ?? [] };
  };
  return { get, asked };
};

describe('resolveSong', () => {
  it('picks the studio track from a real answer', async () => {
    const result = await resolveSong(africa, async () => fixture('itunes-toto-africa.json'));
    expect(result).toMatchObject({ track: { artistName: 'Toto', trackName: 'Africa', releaseYear: 1982, storefront: 'PT', version: 'studio' } });
  });

  it('stays in the Portuguese store when that is enough, and falls back to the US one', async () => {
    const pt = store({ PT: [track({})], US: [track({ trackId: 2 })] });
    expect(await resolveSong(africa, pt.get)).toMatchObject({ track: { trackId: 1, storefront: 'PT' } });
    expect(pt.asked).toEqual(['PT']);
    const us = store({ PT: [track({ trackName: 'Africa (Live)' })], US: [track({ trackId: 2 })] });
    expect(await resolveSong(africa, us.get)).toMatchObject({ track: { trackId: 2, storefront: 'US' } });
  });

  it('prefers studio to remaster, and takes a remaster when there is nothing else', async () => {
    const remaster = track({ trackId: 5, trackName: 'Africa (2011 Remaster)', releaseDate: '1980-01-01' });
    expect(await resolveSong(africa, store({ PT: [remaster, track({})] }).get)).toMatchObject({ track: { trackId: 1 } });
    expect(await resolveSong(africa, store({ PT: [remaster] }).get)).toMatchObject({ track: { trackId: 5, version: 'remaster' } });
  });

  it('does not trust a year that only one track has', async () => {
    const typo = track({ trackId: 7, collectionName: 'Best Hits', releaseDate: '1966-01-01' });
    expect(await resolveSong(africa, store({ PT: [typo, track({}), track({ trackId: 2 })] }).get)).toMatchObject({ track: { trackId: 1 } });
    const live = track({ trackId: 8, trackName: 'Africa (Live)' });
    const reissue = [track({ trackId: 3, releaseDate: '1998-05-28' }), track({ trackId: 4, releaseDate: '1998-05-28' })];
    expect(await resolveSong(africa, store({ PT: [...reissue, track({}), live] }).get)).toMatchObject({ track: { trackId: 1 } });
  });

  it('prefers a real release date to a placeholder', async () => {
    const placeholder = track({ trackId: 6, releaseDate: '1982-01-01' });
    expect(await resolveSong(africa, store({ PT: [placeholder, track({})] }).get)).toMatchObject({ track: { trackId: 1 } });
  });

  it('flags instead of choosing a live version, a missing preview or another artist', async () => {
    const live = [track({ trackName: 'Africa (Live)' }), track({ collectionName: 'Live in Paris' })];
    expect(await resolveSong(africa, store({ PT: live }).get)).toMatchObject({ problem: 'AMBIGUOUS' });
    expect(await resolveSong(africa, store({ PT: [track({ previewUrl: undefined })] }).get)).toMatchObject({ problem: 'NO_PREVIEW' });
    expect(await resolveSong(africa, store({ PT: [track({ artistName: 'Weezer' })] }).get)).toMatchObject({ problem: 'NO_PREVIEW' });
  });

  it('uses the track that the sheet names, whatever its version', async () => {
    const result = await resolveSong({ ...africa, trackIdOverride: 9 }, store({ PT: [track({ trackId: 9, trackName: 'Africa (Live)' })] }).get);
    expect(result).toMatchObject({ track: { trackId: 9, version: 'override' } });
  });
});

const recording = (date: string | undefined, over: Partial<Recording> = {}, types: string[] = [], status = 'Official', by = 'Toto'): Recording => ({
  id: 'r', title: 'Africa', 'artist-credit': [{ name: 'Toto' }],
  releases: [{ title: 'Some release', status, date, 'artist-credit': [{ name: by }], 'release-group': { id: 'g', 'primary-type': 'Album', 'secondary-types': types } }],
  ...over,
});

describe('earliestYear', () => {
  it('finds 1982 among the real recordings', () => {
    expect(earliestYear(africa, fixture('musicbrainz-toto-africa.json').recordings)).toMatchObject({ year: 1982 });
  });

  it('ignores live, video, unofficial, undated and other-artist entries', () => {
    const noise = [
      recording('1970', { disambiguation: 'live, 1970: Paris' }),
      recording('1971', { title: 'Africa (live)' }),
      recording('1972', { video: true }),
      recording('1973', {}, [], 'Bootleg'),
      recording('1974', {}, ['Live']),
      recording('1975', { 'artist-credit': [{ name: 'Weezer' }] }),
      recording(undefined),
    ];
    expect(earliestYear(africa, [...noise, recording('1982-04-08')])).toMatchObject({ year: 1982, recordings: 1 });
    expect(earliestYear(africa, noise)).toMatchObject({ problem: 'no dated official release found' });
  });

  it('counts an original that is labelled as a version', () => {
    expect(earliestYear(africa, [recording('1982', { disambiguation: 'US version' }), recording('1983')])).toMatchObject({ year: 1982 });
  });

  it('keeps a remaster from moving the year', () => {
    expect(earliestYear(africa, [recording('2011', { disambiguation: '2011 remaster' }), recording('1982')])).toMatchObject({ year: 1982 });
  });

  it('reports instead of guessing when a compilation is older, or is all there is', () => {
    const old = recording('1979', {}, ['Compilation'], 'Official', 'Various Artists');
    expect(earliestYear(africa, [old, recording('1982')])).toMatchObject({ problem: expect.stringContaining('1979') });
    expect(earliestYear(africa, [old])).toMatchObject({ problem: expect.stringContaining('only compilations') });
  });

  it('accepts an artist known by another name', () => {
    const rec = recording('1971', { title: 'Grândola, Vila Morena', 'artist-credit': [{ name: 'Zeca Afonso', artist: { name: 'José Afonso' } }] });
    delete rec.releases![0]!['artist-credit'];
    expect(earliestYear({ artist: 'José Afonso', title: 'Grandola Vila Morena' }, [rec])).toMatchObject({ year: 1971 });
  });
});

it('reads every page before deciding on a year', async () => {
  const pages = [Array(100).fill(recording('1990')), [recording('1982')]];
  const get: GetJson = async (url) => ({ count: 101, recordings: pages[Number(new URL(url).searchParams.get('offset')) / 100] });
  expect(await lookUpYear(africa, get)).toMatchObject({ year: 1982 });
});

it('does not trust a year when there are too many recordings to read', async () => {
  const get: GetJson = async () => ({ count: 5000, recordings: Array(100).fill(recording('1990')) });
  expect(await lookUpYear(africa, get)).toMatchObject({ problem: expect.stringContaining('1000') });
});
