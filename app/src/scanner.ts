import { BarcodeDetector, prepareZXingModule } from 'barcode-detector/ponyfill';
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';
import { parseCard, RepeatFilter } from './cards.ts';

const SCAN_EVERY_MS = 120;
const CAMERA_TIMEOUT_MS = 8000;

// Uses the bundled QR decoder. This must run before any BarcodeDetector is created, because creating
// one starts the download, by default from a CDN.
prepareZXingModule({
  overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasmUrl : prefix + path) },
  fireImmediately: true,
}).catch(() => {}); // A failure shows up again, with a message, at the first scan.

export function cameraErrorMessage(error: unknown): string {
  const name = error instanceof Error || error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError') return 'The camera is blocked. Allow it for this app in the phone settings, then try again.';
  if (name === 'NotFoundError') return 'No camera was found on this phone.';
  return 'The camera did not start. Try again.';
}

/**
 * Reads cards from the back camera. While a song plays the camera is paused rather than closed,
 * because asking for it again can make iOS show its permission question again.
 */
export class Scanner {
  private readonly detector = new BarcodeDetector({ formats: ['qr_code'] });
  private readonly repeats = new RepeatFilter();
  private stream: MediaStream | null = null;
  /** Goes up with every start, pause and close, so older loops and camera requests stop. */
  private session = 0;

  constructor(
    private readonly video: HTMLVideoElement,
    private readonly onCard: (id: string) => void,
    private readonly onError: (message: string) => void,
  ) {}

  async start(): Promise<void> {
    const session = ++this.session;
    try {
      if (!this.resumeStream()) await this.openStream(session);
      if (session !== this.session) return;
      this.repeats.resume(performance.now());
      await this.loop(session);
    } catch (error) {
      if (session !== this.session) return;
      this.close();
      this.onError(cameraErrorMessage(error));
    }
  }

  pause(): void {
    this.session++;
    for (const track of this.stream?.getTracks() ?? []) track.enabled = false;
  }

  close(): void {
    this.session++;
    for (const track of this.stream?.getTracks() ?? []) track.stop();
    this.stream = null;
    this.video.srcObject = null;
  }

  private resumeStream(): boolean {
    const track = this.stream?.getVideoTracks()[0];
    if (!track || track.readyState !== 'live' || track.muted) return false;
    track.enabled = true;
    this.video.play().catch(() => {});
    return true;
  }

  private async openStream(session: number): Promise<void> {
    for (const track of this.stream?.getTracks() ?? []) track.stop();
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
    if (session !== this.session) {
      for (const track of stream.getTracks()) track.stop();
      return;
    }
    this.stream = stream;
    this.video.srcObject = stream;
    await new Promise<void>((resolve, reject) => {
      // iOS sometimes hands over a camera that never sends a picture.
      const timeout = setTimeout(() => reject(new Error('No picture')), CAMERA_TIMEOUT_MS);
      this.video.oncanplay = () => {
        clearTimeout(timeout);
        resolve();
      };
      this.video.play().catch(() => {});
    });
  }

  private async loop(session: number): Promise<void> {
    while (session === this.session) {
      if (this.video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
        const codes = await this.detector.detect(this.video);
        if (session !== this.session) return;
        for (const { rawValue } of codes) {
          const id = parseCard(rawValue);
          if (id && this.repeats.accept(id, performance.now())) {
            this.onCard(id);
            break;
          }
        }
      }
      await new Promise((resolve) => setTimeout(resolve, SCAN_EVERY_MS));
    }
  }
}
