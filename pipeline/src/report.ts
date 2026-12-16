import type { Lock } from './lock.ts';

export function formatReport(lock: Lock): string {
  const entries = Object.entries(lock.songs);
  const section = (heading: string, blocks: boolean) => {
    const lines = entries.flatMap(([id, e]) =>
      e.flags
        .filter((f) => f.blocks === blocks)
        .map((f) => `  ${id}  ${f.code.padEnd(13)}  ${e.artist} - ${e.title}\n       ${f.detail}\n       Fix: ${f.fix}`),
    );
    return lines.length ? [`${heading} (${lines.length})`, ...lines, ''] : [];
  };
  const ready = entries.filter(([, e]) => e.flags.length === 0).length;
  return [
    ...section('Blocked: pack and cards will not run until these are fixed', true),
    ...section('To review: these do not block', false),
    `${ready} of ${entries.length} songs have no flags.`,
  ].join('\n');
}

/** Every song with the year and clip that were chosen, for a full read-through. */
export function formatAll(lock: Lock): string {
  return Object.entries(lock.songs)
    .map(([id, e]) => {
      const t = e.itunes && 'track' in e.itunes ? e.itunes.track : undefined;
      const clip = t ? `"${t.trackName}" on "${t.collectionName}" (${t.releaseYear ?? '?'}, ${t.storefront}, ${t.version})` : 'no iTunes clip';
      return `${id}  ${e.year ?? '????'}  ${e.artist} - ${e.title}\n       ${clip}`;
    })
    .join('\n');
}
