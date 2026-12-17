import type { SavedGame } from './game.ts';

/**
 * The imported audio, in IndexedDB. Clips are stored as ArrayBuffers, not Blobs, because iOS 18.4
 * crashed when reading stored Blobs. Every call opens its own connection, because iOS can drop an
 * open one while the app is in the background.
 *
 * Clips are keyed by pack version, so an import that fails half way leaves the current pack intact.
 */
const DB_NAME = 'music-timeline';
const CLIPS = 'clips';
const META = 'meta';
const CURRENT = 'current-pack';
const GAME = 'game';

interface CurrentPack {
  version: string;
  ids: string[];
}

export interface InstalledPack extends CurrentPack {
  /** Songs the phone has lost since the import. */
  missing: string[];
}

const clipKey = (version: string, id: string) => `${version}/${id}`;

const result = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

function open(): Promise<IDBDatabase> {
  const request = indexedDB.open(DB_NAME, 1);
  request.onupgradeneeded = () => {
    request.result.createObjectStore(CLIPS);
    request.result.createObjectStore(META);
  };
  return result(request);
}

/** Runs `work` in one transaction and resolves once it is safely written. */
async function transact<T>(mode: IDBTransactionMode, work: (clips: IDBObjectStore, meta: IDBObjectStore) => Promise<T>): Promise<T> {
  const db = await open();
  try {
    const tx = db.transaction([CLIPS, META], mode);
    const done = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error('Storage failed'));
    });
    const [value] = await Promise.all([work(tx.objectStore(CLIPS), tx.objectStore(META)), done]);
    return value;
  } finally {
    db.close();
  }
}

const currentPack = (meta: IDBObjectStore) => result<CurrentPack | undefined>(meta.get(CURRENT));

async function deleteOtherVersions(clips: IDBObjectStore, keep: string | undefined): Promise<void> {
  for (const key of await result(clips.getAllKeys())) {
    if (keep === undefined || !String(key).startsWith(clipKey(keep, ''))) clips.delete(key);
  }
}

export const installedPack = (): Promise<InstalledPack | null> =>
  transact('readonly', async (clips, meta) => {
    const pack = await currentPack(meta);
    if (!pack) return null;
    const stored = new Set((await result(clips.getAllKeys())).map(String));
    return { ...pack, missing: pack.ids.filter((id) => !stored.has(clipKey(pack.version, id))) };
  });

export const saveClip = (version: string, id: string, clip: ArrayBuffer): Promise<unknown> =>
  transact('readwrite', (clips) => result(clips.put(clip, clipKey(version, id))));

/** Switches to a fully saved pack and drops every other one. */
export const activatePack = (version: string, ids: string[]): Promise<void> =>
  transact('readwrite', async (clips, meta) => {
    await result(meta.put({ version, ids } satisfies CurrentPack, CURRENT));
    await deleteOtherVersions(clips, version);
  });

/** Removes what a failed import left behind. */
export const discardUnfinished = (): Promise<void> =>
  transact('readwrite', async (clips, meta) => deleteOtherVersions(clips, (await currentPack(meta))?.version));

export const loadClip = (version: string, id: string): Promise<ArrayBuffer | undefined> =>
  transact('readonly', (clips) => result<ArrayBuffer | undefined>(clips.get(clipKey(version, id))));

/** The game being scored. It stays on this phone, like the songs. */
export const loadGame = (): Promise<SavedGame | undefined> => transact('readonly', (_, meta) => result<SavedGame | undefined>(meta.get(GAME)));

export const saveGame = (game: SavedGame): Promise<unknown> => transact('readwrite', (_, meta) => result(meta.put(game, GAME)));
