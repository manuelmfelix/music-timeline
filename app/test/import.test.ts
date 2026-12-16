import 'fake-indexeddb/auto';
import { zipSync, strToU8, type Zippable } from 'fflate';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildManifest, buildZip } from '../../pipeline/src/pack.ts';
import { parseManifest } from '../src/audio-pack.ts';
import { importErrorMessage, importPack } from '../src/import.ts';
import { installedPack, loadClip } from '../src/store.ts';

const clip = (seed: number) => Uint8Array.from({ length: 500 }, (_, i) => (i * seed) % 256);
const clips = (...ids: string[]) => new Map(ids.map((id) => [id, clip(Number(id) + 1)]));
/** Built by the pipeline's own code, so both sides are tested against the same format. */
const zipOf = (songs: Map<string, Uint8Array>) => buildZip(buildManifest(songs, new Date('2026-01-01')), songs);
const ignore = () => {};
const failure = (zip: Uint8Array) => importPack(zip, ignore).then(() => 'imported', importErrorMessage);

beforeEach(async () => {
  await new Promise((resolve) => (indexedDB.deleteDatabase('music-timeline').onsuccess = resolve));
});

describe('importing an audio pack', () => {
  it('stores every clip unchanged and reports progress', async () => {
    const steps: string[] = [];
    await importPack(zipOf(clips('001', '002', '003')), (done, total) => steps.push(`${done}/${total}`));
    expect(steps).toEqual(['0/3', '1/3', '2/3', '3/3']);
    const pack = await installedPack();
    expect(pack).toMatchObject({ ids: ['001', '002', '003'], missing: [] });
    expect(new Uint8Array((await loadClip(pack!.version, '002'))!)).toEqual(clip(3));
  });

  it('starts empty', async () => {
    expect(await installedPack()).toBeNull();
  });

  it('replaces the old pack and removes its clips', async () => {
    await importPack(zipOf(clips('001', '002')), ignore);
    const old = (await installedPack())!;
    await importPack(zipOf(clips('002', '003')), ignore);
    const now = (await installedPack())!;
    expect(now.ids).toEqual(['002', '003']);
    expect(await loadClip(old.version, '001')).toBeUndefined();
    expect(await loadClip(now.version, '003')).toBeDefined();
  });

  it('repairs a pack whose clips were lost', async () => {
    const zip = zipOf(clips('001', '002'));
    await importPack(zip, ignore);
    const { version } = (await installedPack())!;
    await new Promise<void>((resolve) => {
      const request = indexedDB.open('music-timeline');
      request.onsuccess = () => {
        const tx = request.result.transaction('clips', 'readwrite');
        tx.objectStore('clips').delete(`${version}/002`);
        tx.oncomplete = () => (request.result.close(), resolve());
      };
    });
    expect((await installedPack())!.missing).toEqual(['002']);
    await importPack(zip, ignore);
    expect((await installedPack())!.missing).toEqual([]);
  });

  it('keeps the current pack when a new one is damaged', async () => {
    await importPack(zipOf(clips('001')), ignore);
    const good = clips('001', '002');
    const manifest = buildManifest(good, new Date('2026-01-01'));
    const bad = buildZip(manifest, new Map([...good, ['002', clip(99)]]));
    expect(await failure(bad)).toMatch(/Song 002 is damaged/);
    const pack = (await installedPack())!;
    expect(pack).toMatchObject({ ids: ['001'], missing: [] });
    expect(await loadClip(manifest.version, '001')).toBeUndefined();
  });

  it('explains what is wrong with the file', async () => {
    const good = clips('001', '002');
    const manifest = buildManifest(good, new Date('2026-01-01'));
    const zip = zipOf(good);
    expect(await failure(strToU8('not a zip'))).toMatch(/not an audio pack/);
    expect(await failure(zip.slice(0, zip.length / 2))).toMatch(/not an audio pack/);
    expect(await failure(zipSync({ 'holiday.jpg': clip(1) } as Zippable))).toMatch(/not an audio pack/);
    expect(await failure(buildZip(manifest, clips('001')))).toMatch(/incomplete: 1 of 2/);
    expect(await failure(buildZip(manifest, clips('001', '002', '003')))).toMatch(/1 unexpected/);
  });

  it('explains a full phone', () => {
    expect(importErrorMessage(new DOMException('', 'QuotaExceededError'))).toMatch(/free space/);
  });
});

describe('manifest', () => {
  const file = { id: '001', bytes: 10, sha256: 'a'.repeat(64) };
  const text = (files: unknown, version: unknown = 'v1') => JSON.stringify({ version, generatedAt: '2026-01-01', files });

  it('accepts a valid one', () => {
    expect(parseManifest(text([file])).files).toEqual([file]);
  });

  it.each([
    ['not JSON', '{'],
    ['null', 'null'],
    ['no version', text([file], '')],
    ['no files', text([])],
    ['a bad ID', text([{ ...file, id: '../1' }])],
    ['a bad checksum', text([{ ...file, sha256: 'xyz' }])],
    ['a bad size', text([{ ...file, bytes: 0 }])],
    ['a repeated ID', text([file, file])],
  ])('rejects %s', (_, json) => {
    expect(() => parseManifest(json)).toThrow(/not an audio pack/);
  });
});
