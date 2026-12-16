import { describe, expect, it } from 'vitest';
import { approve, shuffle } from '../src/approve.ts';
import { formatCsv, parseCsv } from '../src/csv.ts';
import { blockedSongs, itunesKey, musicbrainzKey, syncLock, type Lock } from '../src/lock.ts';
import { parseSongs, SONG_COLUMNS, type Song } from '../src/songs.ts';

const HEADER = SONG_COLUMNS.join(',') + '\n';

describe('csv', () => {
  it('round-trips quotes, commas and accents', () => {
    const text = 'artist,title\nBob Marley,"No Woman, No Cry"\nJosé,"Say ""hi"""\n';
    const csv = parseCsv(text);
    expect(csv.rows[0]).toEqual({ artist: 'Bob Marley', title: 'No Woman, No Cry' });
    expect(csv.rows[1]!.title).toBe('Say "hi"');
    expect(formatCsv(csv)).toBe(text);
  });

  it('reads what Excel saves', () => {
    expect(parseCsv('﻿artist;title\r\nToto;Africa\r\n;\r\n').rows).toEqual([{ artist: 'Toto', title: 'Africa' }]);
  });

  it('points at a line with an unquoted comma', () => {
    expect(() => parseCsv('artist,title\nBob,No Woman, No Cry\n')).toThrow('line 2');
  });
});

describe('parseSongs', () => {
  it('reads overrides and restores leading zeros', () => {
    expect(parseSongs(`${HEADER}7,Toto,Africa,1982,42,12.5,note\n`)).toEqual([
      { id: '007', artist: 'Toto', title: 'Africa', yearOverride: 1982, trackIdOverride: 42, clipStart: 12.5 },
    ]);
  });

  it('reports every problem together', () => {
    const text = `${HEADER}001,Toto,Africa,82,,,\n001,toto,AFRICA,,,,\nabcd,Queen,,,,,\n`;
    expect(() => parseSongs(text)).toThrow(/year_override "82"[^]*used twice[^]*same song[^]*three digits[^]*required/);
  });
});

describe('approve', () => {
  const songs = `${HEADER}001,Toto,Africa,,,,\n`;

  it('appends with the next IDs, leaves existing rows alone and empties the candidates', () => {
    const r = approve(songs, 'artist,title,notes\nQueen,Innuendo,x\nBob Marley,"No Woman, No Cry",\n', 1, () => 0);
    expect(r.songsCsv.startsWith(songs)).toBe(true);
    expect(r.added).toEqual([
      { id: '002', artist: 'Bob Marley', title: 'No Woman, No Cry' },
      { id: '003', artist: 'Queen', title: 'Innuendo' },
    ]);
    expect(parseSongs(r.songsCsv)).toHaveLength(3);
    expect(r.candidatesCsv).toBe('artist,title,notes\n');
  });

  it('never reuses the ID of a removed song', () => {
    expect(approve(songs, 'artist,title\nQueen,Innuendo\n', 20).added[0]!.id).toBe('021');
  });

  it('refuses duplicates and incomplete rows', () => {
    expect(() => approve(songs, 'artist,title\ntoto,Africa\n', 1)).toThrow('already in the deck');
    expect(() => approve(songs, 'artist,title\nQueen,\n', 1)).toThrow('required');
  });

  it('shuffles without losing anything', () => {
    const items = Array.from({ length: 50 }, (_, i) => i);
    expect(shuffle(items).sort((a, b) => a - b)).toEqual(items);
  });
});

describe('syncLock', () => {
  const song: Song = { id: '001', artist: 'Toto', title: 'Africa' };
  const lockFor = (s: Song, itunesYear: number, year: number): Lock => ({
    lastId: 1,
    songs: {
      '001': {
        artist: s.artist, title: s.title, year, yearSource: 'musicbrainz', flags: [],
        itunesFor: itunesKey(s),
        itunes: { track: { trackId: 1, storefront: 'PT', previewUrl: 'https://example.test/1', artistName: 'Toto', trackName: 'Africa', collectionName: 'Toto IV', releaseYear: itunesYear, version: 'studio' } },
        musicbrainzFor: musicbrainzKey(s),
        musicbrainz: { year, release: 'Toto IV', recordings: 1 },
      },
    },
  });
  const codes = (lock: Lock) => lock.songs['001']!.flags.map((f) => f.code);
  const none = () => false;

  it('blocks a song that was never looked up', () => {
    const lock = syncLock({ lastId: 0, songs: {} }, [song], none);
    expect(codes(lock)).toEqual(['NO_PREVIEW', 'NO_YEAR']);
    expect(blockedSongs(lock)).toHaveLength(1);
    expect(lock.lastId).toBe(1);
  });

  it('warns about a year mismatch over 1 without blocking, and year_override clears it', () => {
    expect(codes(syncLock(lockFor(song, 1983, 1982), [song], none))).toEqual([]);
    expect(codes(syncLock(lockFor(song, 1981, 1982), [song], none))).toEqual(['YEAR_MISMATCH']);
    const off = syncLock(lockFor(song, 1990, 1982), [song], none);
    expect(codes(off)).toEqual(['YEAR_MISMATCH']);
    expect(blockedSongs(off)).toEqual([]);
    const fixed = syncLock(lockFor(song, 1990, 1982), [{ ...song, yearOverride: 1981 }], none);
    expect(codes(fixed)).toEqual([]);
    expect(fixed.songs['001']).toMatchObject({ year: 1981, yearSource: 'override' });
  });

  it('lets manual audio replace a missing preview', () => {
    const lock = syncLock({ lastId: 0, songs: {} }, [{ ...song, yearOverride: 1982 }], () => true);
    expect(codes(lock)).toEqual([]);
  });

  it('drops lookups when the sheet changes', () => {
    expect(codes(syncLock(lockFor(song, 1982, 1982), [{ ...song, title: 'Rosanna' }], none))).toEqual(['NO_PREVIEW', 'NO_YEAR']);
    expect(codes(syncLock(lockFor(song, 1982, 1982), [{ ...song, trackIdOverride: 5 }], none))).toEqual(['NO_PREVIEW']);
  });

  it('remembers the last ID after a song is removed', () => {
    expect(syncLock({ lastId: 20, songs: {} }, [song], none).lastId).toBe(20);
  });
});
