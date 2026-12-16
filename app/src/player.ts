/** `blocked` means the phone refused or failed to start the sound by itself, so the user has to tap Play. */
export type PlayerState = 'starting' | 'playing' | 'blocked' | 'stopped' | 'ended';

const START_TIMEOUT_MS = 3000;

/** A very short silent WAV, built here so that no extra file is needed. */
function silence(): Blob {
  const samples = 800;
  const view = new DataView(new ArrayBuffer(44 + samples * 2));
  const text = (at: number, s: string) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  view.setUint32(4, 36 + samples * 2, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 8000, true);
  view.setUint32(28, 16000, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, samples * 2, true);
  return new Blob([view.buffer], { type: 'audio/wav' });
}

/**
 * Plays clips through one reused audio element. iOS only lets an element start by itself after the
 * user has tapped, and that permission stays with the element. Web Audio is not used because the
 * iPhone mute switch silences it.
 */
export class Player {
  private readonly audio = new Audio();
  private clip: Blob | null = null;
  private url: string | null = null;
  /** Goes up with every play and stop, so late answers from an older one are ignored. */
  private turn = 0;

  constructor(private readonly onState: (state: PlayerState) => void) {
    this.audio.preload = 'auto';
    this.audio.addEventListener('playing', () => this.report('playing'));
    this.audio.addEventListener('ended', () => this.report('ended'));
    this.audio.addEventListener('error', () => this.report('blocked'));
    // For example a phone call. The browser also pauses just before "ended", which is not a stop.
    this.audio.addEventListener('pause', () => {
      if (!this.audio.ended) this.report('stopped');
    });
  }

  /** Call directly from a tap. */
  unlock(): void {
    if (this.clip) return;
    this.setSource(silence());
    this.audio.play().catch(() => {});
  }

  load(clip: ArrayBuffer): void {
    this.clip = new Blob([clip], { type: 'audio/mp4' });
  }

  /** Plays the loaded clip from the beginning. The source is rebuilt each time, so a tap also recovers a stuck player. */
  async play(): Promise<void> {
    if (!this.clip) return;
    const turn = ++this.turn;
    this.onState('starting');
    this.setSource(this.clip);
    const timeout = setTimeout(() => {
      if (turn === this.turn && this.audio.currentTime === 0) this.onState('blocked');
    }, START_TIMEOUT_MS);
    try {
      await this.audio.play();
    } catch {
      clearTimeout(timeout);
      if (turn === this.turn) this.onState('blocked');
    }
  }

  stop(): void {
    this.turn++;
    this.audio.pause();
    if (this.clip) this.onState('stopped');
  }

  /** Stops and forgets the clip. */
  unload(): void {
    this.clip = null;
    this.turn++;
    this.audio.pause();
  }

  private report(state: PlayerState): void {
    if (this.clip) this.onState(state);
  }

  private setSource(blob: Blob): void {
    const old = this.url;
    this.url = URL.createObjectURL(blob);
    this.audio.src = this.url;
    if (old) URL.revokeObjectURL(old);
  }
}
