import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface Paths {
  songsCsv: string;
  candidatesCsv: string;
  lock: string;
  manualAudio: string;
  httpCache: string;
  previews: string;
  audioOut: string;
  zip: string;
  songsJson: string;
}

export function pathsFor(root: string): Paths {
  return {
    songsCsv: join(root, 'data/songs.csv'),
    candidatesCsv: join(root, 'data/candidates.csv'),
    lock: join(root, 'data/songs.lock.json'),
    manualAudio: join(root, 'data/manual-audio'),
    httpCache: join(root, '.cache/http'),
    previews: join(root, '.cache/previews'),
    audioOut: join(root, 'dist/audio'),
    zip: join(root, 'dist/audio-pack.zip'),
    songsJson: join(root, 'app/public/songs.json'),
  };
}

/** PIPELINE_ROOT lets a trial run use its own data folder instead of the real deck. */
export const projectRoot = process.env.PIPELINE_ROOT ?? fileURLToPath(new URL('../..', import.meta.url));
