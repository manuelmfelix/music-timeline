/** Text used only for comparing names: lower case, no accents, no punctuation, no leading "the". */
export function normalise(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/['’‘`´]/g, '')
    .replace(/&|\+/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/^the (?=.)/, '');
}

/** `other` is anything the pipeline must not choose by itself. */
export type Version = 'studio' | 'remaster' | 'other';

const OTHER =
  /\b(live|ao vivo|en vivo|em directo|en directo|unplugged|re-?record(ed|ing)?|new recording|version|remix(ed)?|mix|mixed|rmx|dub|karaoke|tribute|cover|instrumental|acoustic|acustico|demo|rehearsal|outtake|alternate|take \d+|session|a cappella|acapella|sped up|slowed|medley|originally performed|in the style of|made famous)\b/i;
const HARMLESS =
  /\b(feat|ft|featuring|with|(single|album|original|studio|lp|stereo|mono|radio) (version|mix|edit)|edit|mono|stereo|explicit|clean|bonus track|from|banda sonora|soundtrack)\b/i;
const REMASTER = /\bremaster(ed|izado|izada)?\b/i;

const stripAccents = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '');

/** True when a note says the recording is a live one. */
export const mentionsLive = (text: string) =>
  /\b(live|ao vivo|en vivo|em direc?to|en directo|unplugged|concert|radio session|bbc session)\b/i.test(stripAccents(text));

/** True when the words name a live, remixed, re-recorded or similar version. */
function mentionsOther(text: string): boolean {
  return OTHER.test(stripAccents(text).replace(new RegExp(HARMLESS.source, 'gi'), ' '));
}

/** Judges the words added to a title, such as "2011 Remaster" or "Live at Wembley". */
export function classifyExtra(extra: string): Version {
  const text = stripAccents(extra).trim();
  if (text === '') return 'studio';
  if (mentionsOther(text) || /\btaylor'?s version\b/i.test(text)) return 'other';
  if (REMASTER.test(text)) return 'remaster';
  return HARMLESS.test(text) ? 'studio' : 'other';
}

/** Splits "Title (Live) [2011 Remaster]" or "Title - Remastered 2011" into title and additions. */
function splitTitle(title: string): { base: string; extras: string[] } {
  const extras: string[] = [];
  let base = title;
  for (;;) {
    const m = /^(.+?)\s*(?:[([]([^()[\]]*)[)\]]|\s[-–—]\s+([^-–—]+)|\s(?:feat\.?|ft\.)\s+(.+))\s*$/i.exec(base);
    if (!m) return { base, extras };
    extras.unshift(m[4] !== undefined ? `feat ${m[4]}` : (m[2] ?? m[3] ?? ''));
    base = m[1]!;
  }
}

/** How `found` relates to the wanted title, or undefined when it is a different song. */
export function matchTitle(wanted: string, found: string): Version | undefined {
  if (normalise(wanted) === normalise(found)) return 'studio';
  const w = splitTitle(wanted);
  const f = splitTitle(found);
  // "(We're Gonna) Rock Around the Clock" is also listed without the opening words.
  const core = (base: string) => normalise(base.replace(/^\([^()]*\)\s*(?=\S)/, ''));
  if (normalise(w.base) !== normalise(f.base) && core(w.base) !== core(f.base)) return undefined;
  const asked = new Set(w.extras.map(normalise));
  // "(I Can't Get No) ..." or "(Parte 1)" that was asked for must be there.
  if (w.extras.some((e) => classifyExtra(e) !== 'studio' && !f.extras.some((x) => normalise(x) === normalise(e)))) return undefined;
  const kinds = f.extras.filter((e) => !asked.has(normalise(e))).map(classifyExtra);
  return kinds.includes('other') ? 'other' : kinds.includes('remaster') ? 'remaster' : 'studio';
}

/** True when the credit is the wanted artist, alone or followed by guests. */
export function matchArtist(wanted: string, credit: string): boolean {
  const w = normalise(wanted);
  if (normalise(credit) === w) return true;
  const lead = credit.split(/\s+(?:feat\.?|ft\.?|featuring|with|x)\s+|\s*[,&]\s*/i)[0] ?? '';
  return normalise(lead) === w;
}

/** Albums that mean the track is not the original studio recording, whatever its title says. */
export function isSuspectAlbum(album: string): boolean {
  return /\(live\b|\[live\b|\blive (at|in|from|on)\b|\bunplugged\b|\bao vivo\b|\ben vivo\b|\ben directo\b|\bem direto\b|\bkaraoke\b|\btribute\b|\bre-?record(ed|ings?)\b|\btaylor'?s version\b/i.test(
    stripAccents(album),
  );
}
