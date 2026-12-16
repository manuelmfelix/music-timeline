/** Formats shared by the pipeline (which writes them) and the app (which reads them). */

export const CARD_PREFIX = 'hg:';
export const SONG_ID = /^\d{3}$/;

export interface ManifestFile {
  id: string;
  bytes: number;
  sha256: string;
}

/** `manifest.json` inside `audio-pack.zip`. */
export interface Manifest {
  version: string;
  generatedAt: string;
  files: ManifestFile[];
}

export interface SongInfo {
  year: number;
  artist: string;
  title: string;
}

/** `songs.json`: song ID to the facts shown on Reveal. */
export type SongIndex = Record<string, SongInfo>;
