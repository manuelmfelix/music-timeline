import '@fontsource/abril-fatface/latin-400.css';
import '@fontsource/dm-sans/latin-400.css';
import '@fontsource/dm-sans/latin-700.css';
import './style.css';
import { registerSW } from 'virtual:pwa-register';
import { drawBoard, nameOf } from './board.ts';
import { cardProblem, parseTypedId } from './cards.ts';
import { FREE_CARD_COST, NAMING_REWARD, REVEAL_HOLD_MS, SKIP_COST } from './constants.ts';
import { fanRecord, fanRecordSvg } from './fan-record.ts';
import { decadeColour, recordSvg } from './record.ts';
import * as rules from './game.ts';
import { holdToTrigger } from './hold.ts';
import { importErrorMessage, importPack } from './import.ts';
import { LOGO_PATH } from './logo.ts';
import type { SongIndex } from './pack.ts';
import { isInstalled, isIos, keepScreenOn } from './platform.ts';
import { Player, type PlayerState } from './player.ts';
import { RULES } from './rules.ts';
import { Scanner } from './scanner.ts';
import { installedPack, loadClip, loadGame, saveGame, type InstalledPack } from './store.ts';

const SCREENS = ['setup', 'modes', 'players', 'board', 'scan', 'playing', 'reveal', 'rules'] as const;
type Screen = (typeof SCREENS)[number];

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

let songs: SongIndex = {};
let pack: InstalledPack | null = null;
let screen: Screen = 'setup';
let card: string | null = null;
let updateReady = false;
/** The last game with a score. It is kept after going Home, to continue later. */
let saved: rules.SavedGame | null = null;
/** True while that game is being played, false when the app only plays songs. */
let scoring = false;
/** The player whose timeline is open on the Board. */
let open = 0;
/** What scanning a card does: play it, or add it to a timeline. */
let purpose: 'play' | 'first' | 'buy' | 'won' = 'play';

const player = new Player(showPlayer);
const scanner = new Scanner($<HTMLVideoElement>('camera'), (id) => void useCard(id), (message) => {
  $('scan-message').textContent = message;
  $('camera-retry').hidden = false;
});

function show(next: Screen): void {
  screen = next;
  for (const name of SCREENS) $(name).hidden = name !== next;
  // Updating reloads the app, so it is never offered in the middle of a song.
  $('update').hidden = !updateReady || next === 'playing' || next === 'reveal' || next === 'rules' || next === 'players';
}

const ready = () => pack !== null && pack.missing.length === 0;

// Setup

function showSetup(): void {
  const needsInstall = isIos() && !isInstalled();
  $('install-ios').hidden = !needsInstall;
  $('import-panel').hidden = needsInstall;

  $('pack-status').textContent = ready()
    ? `${pack!.ids.length} songs ready`
    : pack
      ? 'Some songs are gone from this phone. Import the audio pack again.'
      : 'Import the audio pack once. After that the game works without internet.';
  $('pack-version').textContent = ready() ? `Audio pack ${pack!.version}` : '';
  const playing = saved !== null && rules.winner(saved.game) === -1;
  $('continue').hidden = !playing;
  $('start').hidden = !ready();
  $('start').classList.toggle('primary', !playing);
  $('start').textContent = playing ? 'New game' : 'Start';
  $('score-only').hidden = needsInstall || ready() || playing;
  $('import').textContent = ready() ? 'Import another audio pack' : 'Import audio pack';
  $('import').classList.toggle('primary', !ready());
  $('import-hint').hidden = ready();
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
  scoring = false;
  showSetup();
}

// Keeping score

function showModes(): void {
  $('modes-warning').hidden = saved === null || rules.winner(saved.game) !== -1;
  show('modes');
}

const nameInputs = () => [...document.querySelectorAll<HTMLInputElement>('#names input')];

function showPlayers(): void {
  // The same people often play again.
  const names = saved?.game.mode === 'shared' ? saved.game.players.map((p) => p.name) : ['', ''];
  $('names').replaceChildren();
  for (const name of names) addNameInput(name);
  show('players');
}

function addNameInput(name = ''): HTMLInputElement {
  const input = document.createElement('input');
  const number = nameInputs().length + 1;
  Object.assign(input, { value: name, maxLength: 14, placeholder: `Player ${number}`, autocapitalize: 'words', spellcheck: false });
  input.setAttribute('aria-label', `Name of player ${number}`);
  $('names').append(input);
  limitPlayers();
  return input;
}

function limitPlayers(): void {
  $<HTMLButtonElement>('player-less').disabled = nameInputs().length <= rules.MIN_PLAYERS;
  $<HTMLButtonElement>('player-more').disabled = nameInputs().length >= rules.MAX_PLAYERS;
}

function startGame(mode: rules.GameMode, names: string[]): void {
  saved = { game: rules.newGame(mode, names), past: [] };
  keep();
  scoring = true;
  scanFor('first');
}

function keep(): void {
  saveGame(saved!).catch((error: unknown) => {
    console.error(error);
    $('board-message').textContent = 'This phone could not save the game. Do not close the app.';
  });
}

function continueGame(): void {
  scoring = true;
  showBoard();
}

function showBoard(message = '', newCard?: string): void {
  player.unload();
  scanner.pause();
  card = null;
  const { game } = saved!;
  const focus = [rules.winner(game), newCard ? rules.holder(game, newCard) : -1, rules.needsFirstCard(game), game.turn];
  open = focus.find((i) => i !== -1)!;
  draw(message, newCard);
  show('board');
  window.scrollTo(0, 0);
}

function draw(message = '', newCard?: string): void {
  drawBoard({
    songs, saved: saved!, open, canPlay: ready(), message, newCard,
    onOpen: (i) => {
      open = i;
      draw();
    },
  });
}

function change(game: rules.Game): void {
  saved = rules.remember(saved!, game);
  keep();
}

/** Adds a scanned card to a timeline without playing it. */
function takeCard(id: string): void {
  const { game } = saved!;
  const first = purpose === 'first';
  const taker = first ? rules.needsFirstCard(game) : game.turn;
  change(first ? rules.giveFirstCard(game, id) : purpose === 'buy' ? rules.buyCard(game, id) : rules.addWonCard(game, id));
  const added = `${nameOf(game, taker)}: ${songs[id]!.year}, ${songs[id]!.title}`;
  if (first && rules.needsFirstCard(saved!.game) !== -1) {
    // The camera stays on for the next player.
    $('scan-message').textContent = added;
    $<HTMLInputElement>('typed-id').value = '';
    nameScan();
  } else showBoard(added, first ? undefined : id);
}

function showVerdict(): void {
  $('verdict').hidden = !scoring;
  $('reveal-buttons').hidden = scoring;
  if (!scoring) return;
  const { game } = saved!;
  $<HTMLInputElement>('named').checked = false;
  $('named-label').textContent = `Named artist and title (+${NAMING_REWARD})`;
  const select = $<HTMLSelectElement>('challenger');
  select.hidden = game.mode === 'own';
  select.replaceChildren(new Option('Nobody challenged', ''));
  // From the next player on, which is the order in which they may challenge.
  for (let step = 1; step < game.players.length; step++) {
    const i = (game.turn + step) % game.players.length;
    if (game.players[i]!.tokens > 0) select.add(new Option(`${game.players[i]!.name} challenged`, String(i)));
  }
  $('stolen').hidden = true;
}

const challenger = (): number | undefined => {
  const { value } = $<HTMLSelectElement>('challenger');
  return value === '' ? undefined : Number(value);
};

function endTurn(result: rules.Verdict['result']): void {
  if (screen !== 'reveal' || card === null) return;
  const id = card;
  const { game } = saved!;
  const verdict = { result, named: $<HTMLInputElement>('named').checked, challenger: challenger() };
  change(rules.finishTurn(game, id, verdict));
  clearReveal();
  const taker = result === 'stolen' ? verdict.challenger! : game.turn;
  const verb = game.mode === 'own' ? 'You keep' : `${nameOf(game, taker)} ${result === 'stolen' ? 'takes' : 'keeps'}`;
  if (result === 'wrong') showBoard('The card is discarded.');
  else showBoard(`${verb} the card.`, id);
}

// Scan

function scanFor(next: typeof purpose): void {
  purpose = next;
  showScan();
}

function nameScan(): void {
  const game = saved?.game;
  const first = game && purpose === 'first' ? rules.needsFirstCard(game) : -1;
  $('scan-title').textContent =
    purpose === 'buy'
      ? `Buy a card for ${FREE_CARD_COST} tokens`
      : purpose === 'won'
        ? 'Scan the card you won'
        : first !== -1
          ? game!.mode === 'own' ? 'Scan your first card' : `Scan ${nameOf(game!, first)}'s first card`
          : 'Scan a card';
  $('typed-go').textContent = purpose === 'play' ? 'Play' : 'Add';
  $('home-from-scan').textContent = scoring ? 'Back' : 'Home';
}

function showScan(): void {
  player.unload();
  card = null;
  nameScan();
  $('scan-message').textContent = '';
  $('camera-retry').hidden = true;
  $<HTMLInputElement>('typed-id').value = '';
  show('scan');
  void scanner.start();
}

async function useCard(id: string): Promise<void> {
  if (screen !== 'scan') return;
  const adding = purpose !== 'play';
  // Only playing a card needs its song on this phone.
  const problem = cardProblem(id, songs, new Set(adding ? [id] : pack?.ids));
  if (problem) {
    $('scan-message').textContent =
      problem === 'update-app'
        ? `Card ${id} is newer than this app. Update the app: connect to the internet and open it again.`
        : `Card ${id} needs a newer audio pack.`;
    return;
  }
  const owner = scoring ? rules.holder(saved!.game, id) : -1;
  if (owner !== -1) {
    $('scan-message').textContent = `This card is already in ${saved!.game.mode === 'own' ? 'your' : `${nameOf(saved!.game, owner)}'s`} timeline.`;
    return;
  }
  if (adding) {
    takeCard(id);
    return;
  }
  const clip = await loadClip(pack!.version, id).catch(() => undefined);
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
  $('home-from-playing').textContent = scoring ? 'Back' : 'Home';
  $('skip').hidden = !scoring;
  $('skip').textContent = `Skip (-${SKIP_COST} token)`;
  $<HTMLButtonElement>('skip').disabled = !scoring || !rules.canPay(saved!.game, saved!.game.turn, SKIP_COST);
  $('next').hidden = scoring;
  $('playing').classList.toggle('scoring', scoring);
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
  $('reveal').classList.toggle('scoring', scoring);
  showVerdict();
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
$('rules-from-board').addEventListener('click', () => showRules(showBoard));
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
  showModes();
});
$('continue').addEventListener('click', () => {
  player.unlock();
  keepScreenOn();
  continueGame();
});
$('score-only').addEventListener('click', () => {
  keepScreenOn();
  startGame('own', ['You']);
});
$('mode-none').addEventListener('click', () => {
  scoring = false;
  scanFor('play');
});
$('mode-shared').addEventListener('click', showPlayers);
$('mode-own').addEventListener('click', () => startGame('own', ['You']));
$('modes-back').addEventListener('click', goHome);
$('players-back').addEventListener('click', showModes);
$('player-more').addEventListener('click', () => addNameInput().focus());
$('player-less').addEventListener('click', () => {
  nameInputs().at(-1)!.remove();
  limitPlayers();
});
$('players-form').addEventListener('submit', (e) => {
  e.preventDefault();
  startGame('shared', nameInputs().map((input) => input.value));
});
$('board-scan').addEventListener('click', () => scanFor(rules.needsFirstCard(saved!.game) === -1 ? 'play' : 'first'));
$('board-buy').addEventListener('click', () => scanFor('buy'));
$('board-won').addEventListener('click', () => scanFor('won'));
$('board-new').addEventListener('click', showModes);
$('board-undo').addEventListener('click', () => {
  saved = rules.undo(saved!);
  keep();
  showBoard('The last step was undone.');
});
for (const [id, by] of [['token-less', -1], ['token-more', 1]] as const) {
  $(id).addEventListener('click', () => {
    change(rules.changeTokens(saved!.game, open, by));
    draw();
  });
}
$('skip').addEventListener('click', () => {
  change(rules.skipSong(saved!.game));
  scanFor('play');
});
$('challenger').addEventListener('change', () => {
  const i = challenger();
  $('stolen').hidden = i === undefined;
  if (i !== undefined) $('stolen').textContent = `${saved!.game.players[i]!.name} was right and takes it`;
});
$('verdict').addEventListener('submit', (e) => e.preventDefault());
for (const result of ['correct', 'wrong', 'stolen'] as const) $(result).addEventListener('click', () => endTurn(result));
$('camera-retry').addEventListener('click', showScan);
$('typed-card').addEventListener('submit', (e) => {
  e.preventDefault();
  const id = parseTypedId($<HTMLInputElement>('typed-id').value);
  if (id) void useCard(id);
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
const leave = () => (scoring ? showBoard() : goHome());
$('home-from-scan').addEventListener('click', leave);
$('home-from-playing').addEventListener('click', leave);
$('home-from-board').addEventListener('click', goHome);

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

async function restoreGame(): Promise<void> {
  const found = await loadGame().catch(() => undefined);
  const cards = [found?.game, ...(found?.past ?? [])].flatMap((g) => g?.players.flatMap((p) => p.cards) ?? []);
  if (found && cards.every((id) => Object.hasOwn(songs, id))) saved = found;
}

async function launch(): Promise<void> {
  if (import.meta.env.PROD) $('offline-status').textContent = 'Saving the app on this phone. Stay online…';
  // Part of the app itself: the service worker serves it from the phone.
  songs = (await (await fetch('./songs.json')).json()) as SongIndex;
  await refreshPack();
  await restoreGame();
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
