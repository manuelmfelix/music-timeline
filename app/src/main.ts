import '@fontsource/abril-fatface/latin-400.css';
import '@fontsource/dm-sans/latin-400.css';
import '@fontsource/dm-sans/latin-700.css';
import './style.css';
import { registerSW } from 'virtual:pwa-register';
import { cardProblem, parseTypedId } from './cards.ts';
import { REVEAL_HOLD_MS } from './constants.ts';
import { fanRecord, fanRecordSvg } from './fan-record.ts';
import { decadeColour, recordSvg } from './record.ts';
import { holdToTrigger } from './hold.ts';
import { importErrorMessage, importPack } from './import.ts';
import { LOGO_PATH } from './logo.ts';
import type { SongIndex } from './pack.ts';
import { isInstalled, isIos, keepScreenOn } from './platform.ts';
import { Player, type PlayerState } from './player.ts';
import { RULES } from './rules.ts';
import { Scanner } from './scanner.ts';
import { installedPack, loadClip, type InstalledPack } from './store.ts';

type Screen = 'setup' | 'scan' | 'playing' | 'reveal' | 'rules';
const SCREENS: Screen[] = ['setup', 'scan', 'playing', 'reveal', 'rules'];

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

let songs: SongIndex = {};
let pack: InstalledPack | null = null;
let screen: Screen = 'setup';
let card: string | null = null;
let updateReady = false;

const player = new Player(showPlayer);
const scanner = new Scanner($<HTMLVideoElement>('camera'), (id) => void playCard(id), (message) => {
  $('scan-message').textContent = message;
  $('camera-retry').hidden = false;
});

function show(next: Screen): void {
  screen = next;
  for (const name of SCREENS) $(name).hidden = name !== next;
  // Updating reloads the app, so it is never offered in the middle of a song.
  $('update').hidden = !updateReady || next === 'playing' || next === 'reveal' || next === 'rules';
}

// Setup

function showSetup(): void {
  const needsInstall = isIos() && !isInstalled();
  $('install-ios').hidden = !needsInstall;
  $('import-panel').hidden = needsInstall;

  const ready = pack !== null && pack.missing.length === 0;
  $('pack-status').textContent = ready
    ? `${pack!.ids.length} songs ready`
    : pack
      ? 'Some songs are gone from this phone. Import the audio pack again.'
      : 'Import the audio pack once. After that the game works without internet.';
  $('pack-version').textContent = ready ? `Audio pack ${pack!.version}` : '';
  $('start').hidden = !ready;
  $('import').textContent = ready ? 'Import another audio pack' : 'Import audio pack';
  $('import').classList.toggle('primary', !ready);
  $('import-hint').hidden = ready;
  show('setup');
}

async function runImport(file: File): Promise<void> {
  const progress = $<HTMLProgressElement>('import-progress');
  const buttons = [$<HTMLButtonElement>('import'), $<HTMLButtonElement>('start')];
  for (const b of buttons) b.disabled = true;
  $('import-error').textContent = '';
  $('pack-version').textContent = '';
  $('pack-status').textContent = 'Reading the file…';
  progress.removeAttribute('value');
  progress.hidden = false;
  let problem = '';
  try {
    await importPack(new Uint8Array(await file.arrayBuffer()), (done, total) => {
      progress.max = total;
      progress.value = done;
      $('pack-status').textContent = `Importing ${done} of ${total}`;
    });
    // Asks the phone not to clear the songs when it runs low on space.
    await navigator.storage?.persist?.().catch(() => false);
  } catch (error) {
    console.error(error);
    problem = importErrorMessage(error);
  }
  progress.hidden = true;
  for (const b of buttons) b.disabled = false;
  await refreshPack();
  $('import-error').textContent = problem;
  showSetup();
}

async function refreshPack(): Promise<void> {
  try {
    pack = await installedPack();
  } catch (error) {
    console.error(error);
    pack = null;
    $('import-error').textContent = 'This phone did not let the app read its storage. Close the app and open it again.';
  }
}

/** Stops the song and the camera. The imported songs stay. */
function goHome(): void {
  player.unload();
  scanner.close();
  card = null;
  showSetup();
}

// Scan

function showScan(): void {
  player.unload();
  card = null;
  $('scan-message').textContent = '';
  $('camera-retry').hidden = true;
  $<HTMLInputElement>('typed-id').value = '';
  show('scan');
  void scanner.start();
}

async function playCard(id: string): Promise<void> {
  if (screen !== 'scan' || !pack) return;
  const problem = cardProblem(id, songs, new Set(pack.ids));
  if (problem) {
    $('scan-message').textContent =
      problem === 'update-app'
        ? `Card ${id} is newer than this app. Update the app: connect to the internet and open it again.`
        : `Card ${id} needs a newer audio pack.`;
    return;
  }
  const clip = await loadClip(pack.version, id).catch(() => undefined);
  if (screen !== 'scan') return;
  if (!clip) {
    scanner.close();
    await refreshPack();
    showSetup();
    return;
  }
  scanner.pause();
  ($('typed-id') as HTMLInputElement).blur();
  card = id;
  show('playing');
  $('play').textContent = 'Play';
  player.load(clip);
  void player.play();
}

// Playing

function showPlayer(state: PlayerState): void {
  const active = state === 'starting' || state === 'playing';
  $('spinning-record').classList.toggle('spinning', state === 'playing');
  $('play-message').textContent = state === 'blocked' ? 'Tap Play to hear the song.' : '';
  if (state === 'playing') $('play').textContent = 'Replay';
  $<HTMLButtonElement>('stop').disabled = !active;
  $('next').classList.toggle('waiting', active);
}

// Reveal

function showReveal(): void {
  const song = card === null ? undefined : songs[card];
  if (!song) return;
  $('reveal-year').textContent = String(song.year);
  $('reveal-artist').textContent = song.artist;
  $('reveal-title').textContent = song.title;
  const fan = fanRecord(song.artist);
  const colour = decadeColour(song.year);
  $('reveal-record').innerHTML = fan ? fanRecordSvg(fan) : recordSvg(colour);
  $('reveal-year').style.color = colour;
  show('reveal');
}

function clearReveal(): void {
  for (const id of ['reveal-year', 'reveal-artist', 'reveal-title', 'reveal-record']) $(id).textContent = '';
  $('reveal-year').style.color = '';
}

// Rules

let leaveRules = showSetup;

function showRules(back: () => void): void {
  leaveRules = back;
  scanner.close();
  show('rules');
  window.scrollTo(0, 0);
}

function writeRules(): void {
  for (const { heading, ordered, items } of RULES) {
    const title = document.createElement('h2');
    title.textContent = heading;
    const list = document.createElement(ordered ? 'ol' : 'ul');
    for (const item of items) list.appendChild(document.createElement('li')).textContent = item;
    $('rules-text').append(title, list);
  }
}

// Wiring

$('logo').setAttribute('d', LOGO_PATH);
writeRules();
$('rules-from-setup').addEventListener('click', () => showRules(showSetup));
$('rules-from-scan').addEventListener('click', () => showRules(showScan));
$('rules-back').addEventListener('click', () => leaveRules());

$('import').addEventListener('click', () => {
  player.unlock();
  $('pack-file').click();
});
$<HTMLInputElement>('pack-file').addEventListener('change', (e) => {
  const input = e.currentTarget as HTMLInputElement;
  const file = input.files?.[0];
  if (file) void runImport(file).finally(() => (input.value = ''));
});
$('start').addEventListener('click', () => {
  player.unlock();
  keepScreenOn();
  showScan();
});
$('camera-retry').addEventListener('click', showScan);
$('typed-card').addEventListener('submit', (e) => {
  e.preventDefault();
  const id = parseTypedId($<HTMLInputElement>('typed-id').value);
  if (id) void playCard(id);
  else $('scan-message').textContent = 'Type the number printed on the card, for example 042.';
});
$('play').addEventListener('click', () => void player.play());
$('stop').addEventListener('click', () => player.stop());
$('next').addEventListener('click', showScan);
$('reveal-hold').style.setProperty('--hold', `${REVEAL_HOLD_MS}ms`);
holdToTrigger($('reveal-hold'), REVEAL_HOLD_MS, showReveal);
$('reveal-back').addEventListener('click', () => {
  clearReveal();
  show('playing');
});
$('reveal-next').addEventListener('click', () => {
  clearReveal();
  showScan();
});
$('home-from-scan').addEventListener('click', goHome);
$('home-from-playing').addEventListener('click', goHome);

// The camera is released in the background and opened again on return.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') scanner.close();
  else if (screen === 'scan') showScan();
});

const update = registerSW({
  onNeedRefresh() {
    updateReady = true;
    show(screen);
  },
  onRegisterError(error) {
    console.error(error);
    $('offline-status').textContent = 'The app could not be saved on this phone, so it needs internet. Close it and open it again.';
  },
});
$('update').addEventListener('click', () => void update(true));

async function launch(): Promise<void> {
  if (import.meta.env.PROD) $('offline-status').textContent = 'Saving the app on this phone. Stay online…';
  // Part of the app itself: the service worker serves it from the phone.
  songs = (await (await fetch('./songs.json')).json()) as SongIndex;
  await refreshPack();
  showSetup();
  if (import.meta.env.PROD) {
    await navigator.serviceWorker.ready;
    $('offline-status').textContent = 'The app is saved and works offline.';
  }
}
launch().catch((error: unknown) => {
  console.error(error);
  document.body.textContent = 'The app did not load. Connect to the internet, close it and open it again.';
});
