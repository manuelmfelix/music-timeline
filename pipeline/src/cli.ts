import { readFileSync } from 'node:fs';
import { approve } from './approve.ts';
import { findManualAudio, makeClip } from './audio.ts';
import { cachedJson, writeFileAtomic } from './http.ts';
import { resolveSong } from './itunes.ts';
import { itunesKey, loadLock, musicbrainzKey, saveLock, syncLock } from './lock.ts';
import { lookUpYear } from './musicbrainz.ts';
import { pack } from './pack.ts';
import { pathsFor, projectRoot } from './paths.ts';
import { formatAll, formatReport } from './report.ts';
import { loadSongs } from './songs.ts';

const USAGE = `Usage: npm run pipeline -- <step> [song IDs] [options]

  approve   give every song in data/candidates.csv an ID and move it to data/songs.csv
  resolve   find each song's preview on iTunes
  years     find each song's first release year on MusicBrainz
  report    list songs that are blocked or need a look (--all lists every song)
  audio     download and encode the clips
  pack      write dist/audio-pack.zip and app/public/songs.json

  --refresh  with resolve or years: ask again instead of using the saved answers
  Song IDs limit resolve, years and audio to those songs.`;

const paths = pathsFor(projectRoot);
const args = process.argv.slice(2);
const step = args.find((a) => !a.startsWith('--')) ?? '';
const options = new Set(args.filter((a) => a.startsWith('--')));
const only = args.filter((a) => !a.startsWith('--')).slice(1);

const hasManual = (id: string) => findManualAudio(paths.manualAudio, id) !== undefined;

function open() {
  const songs = loadSongs(paths.songsCsv);
  const unknown = only.filter((id) => !songs.some((s) => s.id === id));
  if (unknown.length) throw new Error(`Not in songs.csv: ${unknown.join(', ')}`);
  const lock = syncLock(loadLock(paths.lock), songs, hasManual);
  return { songs, lock, chosen: only.length ? songs.filter((s) => only.includes(s.id)) : songs };
}

/** Runs a lookup for each song and saves after every one, so a failure loses nothing. */
async function lookUp(kind: 'resolve' | 'years') {
  let { songs, lock, chosen } = open();
  const refresh = options.has('--refresh');
  // Apple allows about 20 searches a minute, MusicBrainz one request a second.
  const get = cachedJson(paths.httpCache, kind === 'resolve' ? 3200 : 1100);
  const failed: string[] = [];
  for (const song of chosen) {
    const entry = lock.songs[song.id]!;
    if (kind === 'years' && song.yearOverride !== undefined) {
      console.log(`${song.id}  ${song.artist} - ${song.title}  ${song.yearOverride} (set by hand)`);
      continue;
    }
    try {
      if (kind === 'resolve') Object.assign(entry, { itunes: await resolveSong(song, get, refresh), itunesFor: itunesKey(song) });
      else Object.assign(entry, { musicbrainz: await lookUpYear(song, get, refresh), musicbrainzFor: musicbrainzKey(song) });
    } catch (error) {
      failed.push(`  ${song.id} ${song.artist} - ${song.title}: ${(error as Error).message}`);
      continue;
    }
    lock = syncLock(lock, songs, hasManual);
    saveLock(paths.lock, lock);
    const { year, flags } = lock.songs[song.id]!;
    const codes = flags.filter((f) => (kind === 'resolve' ? f.code !== 'NO_YEAR' : f.code === 'NO_YEAR' || f.code === 'YEAR_MISMATCH')).map((f) => f.code);
    console.log(`${song.id}  ${song.artist} - ${song.title}  ${codes.join(' ') || (kind === 'years' ? year : 'ok')}`);
  }
  if (failed.length) throw new Error(`${failed.length} lookups failed, run the step again:\n${failed.join('\n')}`);
}

async function audio() {
  const { lock, chosen } = open();
  const failed: string[] = [];
  for (const song of chosen) {
    try {
      console.log(`${song.id}  ${song.artist} - ${song.title}  ${await makeClip(song, lock, paths)}`);
    } catch (error) {
      failed.push(`  ${song.id} ${song.artist} - ${song.title}: ${(error as Error).message}`);
    }
  }
  if (failed.length) throw new Error(`${failed.length} clips failed:\n${failed.join('\n')}`);
}

async function main() {
  switch (step) {
    case 'approve': {
      const lock = loadLock(paths.lock);
      const result = approve(readFileSync(paths.songsCsv, 'utf8'), readFileSync(paths.candidatesCsv, 'utf8'), lock.lastId);
      if (result.added.length === 0) return console.log('candidates.csv is empty, nothing to approve.');
      // The last ID goes first: if a later write fails, a gap is harmless but a reused ID is not.
      saveLock(paths.lock, { ...lock, lastId: result.lastId });
      writeFileAtomic(paths.songsCsv, result.songsCsv);
      writeFileAtomic(paths.candidatesCsv, result.candidatesCsv);
      for (const s of result.added) console.log(`${s.id}  ${s.artist} - ${s.title}`);
      return;
    }
    case 'resolve':
    case 'years':
      return lookUp(step);
    case 'report': {
      const { lock } = open();
      saveLock(paths.lock, lock);
      if (options.has('--all')) console.log(formatAll(lock) + '\n');
      return console.log(formatReport(lock));
    }
    case 'audio':
      return audio();
    case 'pack': {
      const { songs, lock } = open();
      saveLock(paths.lock, lock);
      const manifest = pack(songs, lock, paths);
      const mb = manifest.files.reduce((n, f) => n + f.bytes, 0) / 1e6;
      console.log(`Packed ${manifest.files.length} songs, ${mb.toFixed(1)} MB, version ${manifest.version}`);
      const unsure = Object.entries(lock.songs).filter(([, e]) => e.flags.length > 0);
      if (unsure.length) console.log(`Warning: the year is not confirmed for ${unsure.map(([id]) => id).join(', ')}. See "report" before printing cards.`);
      return;
    }
    default:
      console.log(USAGE);
      if (step) process.exitCode = 1;
  }
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
