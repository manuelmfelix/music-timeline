import { randomInt } from 'node:crypto';
import { parseCsv, formatCsv, type Csv } from './csv.ts';
import { songKey } from './songs.ts';

/** Fisher-Yates. `random(n)` returns a whole number from 0 to n - 1. */
export function shuffle<T>(items: T[], random: (n: number) => number = randomInt): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = random(i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

export interface Approval {
  songsCsv: string;
  candidatesCsv: string;
  lastId: number;
  added: { id: string; artist: string; title: string }[];
}

/** Moves every candidate to the end of the song sheet, in random order, with the next free IDs. */
export function approve(songsText: string, candidatesText: string, lastId: number, random?: (n: number) => number): Approval {
  const songs = parseCsv(songsText);
  const candidates = parseCsv(candidatesText);
  for (const column of ['artist', 'title']) {
    if (!candidates.header.includes(column)) throw new Error(`candidates.csv is missing the column "${column}"`);
  }
  const seen = new Set(songs.rows.map((r) => songKey(r.artist!, r.title!)));
  const problems: string[] = [];
  for (const c of candidates.rows) {
    const name = `${c.artist || '(no artist)'} - ${c.title || '(no title)'}`;
    if (!c.artist || !c.title) problems.push(`${name}: artist and title are required`);
    const key = songKey(c.artist!, c.title!);
    if (seen.has(key)) problems.push(`${name}: already in the deck or listed twice`);
    seen.add(key);
  }
  if (problems.length) throw new Error(`candidates.csv has problems:\n  ${problems.join('\n  ')}`);

  let next = Math.max(lastId, 0, ...songs.rows.map((r) => Number(r.id)));
  if (next + candidates.rows.length > 999) throw new Error('Three-digit IDs have run out');
  const added = shuffle(candidates.rows, random).map((c) => ({ ...c, id: String(++next).padStart(3, '0'), artist: c.artist!, title: c.title! }));
  const all: Csv = { ...songs, rows: [...songs.rows, ...added] };
  return {
    songsCsv: formatCsv(all),
    candidatesCsv: formatCsv({ ...candidates, rows: [] }),
    lastId: next,
    added: added.map(({ id, artist, title }) => ({ id, artist, title })),
  };
}
