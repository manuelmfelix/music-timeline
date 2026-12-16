import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Manifest } from '../../app/src/pack.ts';
import { clipPath, makeClip } from '../src/audio.ts';
import { cachedJson } from '../src/http.ts';
import { syncLock } from '../src/lock.ts';
import { pack } from '../src/pack.ts';
import { pathsFor } from '../src/paths.ts';
import type { Song } from '../src/songs.ts';

const root = mkdtempSync(join(tmpdir(), 'pipeline-test-'));
const paths = pathsFor(root);
const song: Song = { id: '001', artist: 'Test Artist', title: 'Secret Title', yearOverride: 1982, clipStart: 5 };
const lock = syncLock({ lastId: 0, songs: {} }, [song], () => true);

beforeAll(() => {
  mkdirSync(paths.manualAudio, { recursive: true });
  // 40s quiet stereo tone with a title tag.
  execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=40', '-af', 'volume=0.05', '-ac', '2', '-metadata', 'title=Secret Title', join(paths.manualAudio, '001.flac')]);
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe('makeClip and pack', () => {
  it('refuses to pack before the clips exist, and writes nothing', () => {
    expect(() => pack([song], lock, paths)).toThrow('Run "audio" first');
    expect(existsSync(paths.zip)).toBe(false);
  });

  it('makes a 30s mono clip without any tags', async () => {
    expect(await makeClip(song, lock, paths)).toBe('made');
    const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', clipPath(paths, '001')], { encoding: 'utf8' }));
    expect(probe.streams).toHaveLength(1);
    expect(probe.streams[0]).toMatchObject({ codec_name: 'aac', channels: 1, sample_rate: '44100' });
    expect(Math.abs(Number(probe.format.duration) - 30)).toBeLessThan(0.1);
    expect(readFileSync(clipPath(paths, '001')).includes('Secret Title')).toBe(false);
  });

  it('does not redo a clip until its source or start changes', async () => {
    expect(await makeClip(song, lock, paths)).toBe('current');
    const moved = { ...song, clipStart: 0 };
    expect(() => pack([moved], lock, paths)).toThrow('out of date');
    await expect(makeClip({ ...song, clipStart: 39 }, lock, paths)).rejects.toThrow('only 1.0s');
  });

  it('packs clips with a manifest that matches them', () => {
    const manifest = pack([song], lock, paths);
    const files = unzipSync(new Uint8Array(readFileSync(paths.zip)));
    expect(Object.keys(files).sort()).toEqual(['001.m4a', 'manifest.json']);
    expect(JSON.parse(strFromU8(files['manifest.json']!)) as Manifest).toEqual(manifest);
    expect(manifest.files[0]).toEqual({ id: '001', bytes: files['001.m4a']!.length, sha256: createHash('sha256').update(files['001.m4a']!).digest('hex') });
    expect(JSON.parse(readFileSync(paths.songsJson, 'utf8'))).toEqual({ '001': { year: 1982, artist: 'Test Artist', title: 'Secret Title' } });
  });

  it('refuses to pack while a song is blocked', () => {
    const blocked = syncLock({ lastId: 0, songs: {} }, [{ ...song, yearOverride: undefined }], () => true);
    expect(() => pack([song], blocked, paths)).toThrow('NO_YEAR');
  });
});

describe('cachedJson', () => {
  it('asks once, then answers from disk', async () => {
    let calls = 0;
    const fake = (async () => (calls++, Response.json({ calls }))) as unknown as typeof fetch;
    const dir = join(root, 'http');
    expect(await cachedJson(dir, 0, fake)('https://example.test/a')).toEqual({ calls: 1 });
    expect(await cachedJson(dir, 0, fake)('https://example.test/a')).toEqual({ calls: 1 });
    expect(await cachedJson(dir, 0, fake)('https://example.test/a', { refresh: true })).toEqual({ calls: 2 });
  });

  it('never caches a failure', async () => {
    const fake = (async () => new Response('', { status: 404 })) as unknown as typeof fetch;
    const dir = join(root, 'http-fail');
    await expect(cachedJson(dir, 0, fake)('https://example.test/a')).rejects.toThrow('404');
    expect(existsSync(dir)).toBe(false);
  });
});
