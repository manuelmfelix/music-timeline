import { CARD_PREFIX, SONG_ID, type SongIndex } from './pack.ts';

/** The song ID in a scanned QR code, or null for anything that is not one of our cards. */
export function parseCard(text: string): string | null {
  if (!text.startsWith(CARD_PREFIX)) return null;
  const id = text.slice(CARD_PREFIX.length);
  return SONG_ID.test(id) ? id : null;
}

/** A card number typed by hand: "42", "042" and "hg:042" all mean card 042. */
export function parseTypedId(text: string): string | null {
  const digits = text.trim().toLowerCase().replace(CARD_PREFIX, '');
  return /^\d{1,3}$/.test(digits) ? digits.padStart(3, '0') : null;
}

export type CardProblem = 'update-app' | 'update-pack';

/** Why a card cannot be played, or null when it can. */
export function cardProblem(id: string, songs: SongIndex, audioIds: ReadonlySet<string>): CardProblem | null {
  if (!Object.hasOwn(songs, id)) return 'update-app';
  return audioIds.has(id) ? null : 'update-pack';
}

/**
 * Stops the card that was just played from starting again while it is still in front of the camera.
 * It counts as a new scan once it has been out of view for `gapMs`.
 */
export class RepeatFilter {
  private last: string | null = null;
  private seenAt = 0;

  constructor(private readonly gapMs = 1000) {}

  /** Call when the camera starts looking again. */
  resume(now: number): void {
    this.seenAt = now;
  }

  accept(id: string, now: number): boolean {
    const repeat = id === this.last && now - this.seenAt < this.gapMs;
    this.last = id;
    this.seenAt = now;
    return !repeat;
  }
}
