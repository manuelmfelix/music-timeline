import '@fontsource/abril-fatface/latin-400.css';
import '@fontsource/dm-sans/latin-400.css';
import '@fontsource/dm-sans/latin-700.css';
import './style.css';
import { registerSW } from 'virtual:pwa-register';
import { drawBoard, nameOf } from './board.ts';
import { cardProblem, parseTypedId } from './cards.ts';
import { CHALLENGE_COST, FREE_CARD_COST, NAMING_REWARD, REVEAL_HOLD_MS, SKIP_COST } from './constants.ts';
import { fanRecord, fanRecordSvg } from './fan-record.ts';
import { homeBackSvg } from './home-record.ts';
import { decadeColour, recordSvg } from './record.ts';
import * as rules from './game.ts';
import { MODES, type Mode } from './modes.ts';
import { drawPlace, newRound } from './place.ts';
import { holdToTrigger } from './hold.ts';
import { importErrorMessage, importPack } from './import.ts';
import { LOGO_PATH } from './logo.ts';
import type { SongIndex } from './pack.ts';
import { isInstalled, isIos, keepScreenOn } from './platform.ts';
import { Player, type PlayerState } from './player.ts';
import { RULES } from './rules.ts';
import { Scanner } from './scanner.ts';
import { installedPack, loadClip, loadGame, saveGame, type InstalledPack } from './store.ts';

const SCREENS = ['setup', 'modes', 'players', 'board', 'scan', 'playing', 'place', 'reveal', 'rules'] as const;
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
/** The choices of this turn in a digital game. */
let round = newRound();
/** What scanning a card does: play it, or add it to a timeline. */
type Purpose = 'play' | 'first' | 'buy' | 'won';
let purpose: Purpose = 'play';

const player = new Player(showPlayer);
const scanner = new Scanner($<HTMLVideoElement>('camera'), (id) => void useCard(id), (message) => {
  $('scan-message').textContent = message;
  $('camera-retry').hidden = false;
});

function show(next: Screen): void {
  screen = next;
  for (const name of SCREENS) $(name).hidden = name !== next;
  // Updating reloads the app, so it is never offered in the middle of a song.
  $('update').hidden = !updateReady || !['setup', 'modes', 'board', 'scan'].includes(next);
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
  // A digital game cannot go on without the songs.
  const playing = saved !== null && rules.winner(saved.game) === -1 && (saved.game.mode === 'own' || ready());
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

/** Colours the screens of this mode. Playing, Place and Reveal keep their own colours. */
function setMode(mode: Mode): void {
  scoring = mode !== 'main';
  document.body.dataset.mode = mode;
  $('scan-mode').textContent = MODES[mode].name;
}

function showModes(): void {
  $('modes-warning').hidden = saved === null || rules.winner(saved.game) !== -1;
  show('modes');
}

const nameInputs = () => [...document.querySelectorAll<HTMLInputElement>('#names input')];

function showPlayers(): void {
  setMode('digital');
  // The same people often play again.
  const names = saved?.game.mode === 'digital' ? saved.game.players.map((p) => p.name) : ['', ''];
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

function startOwnGame(): void {
  setMode('own');
  saved = { game: rules.newOwnGame(), past: [] };
  keep();
  scanFor('first');
}

function startDigitalGame(names: string[]): void {
  const playable = pack!.ids.filter((id) => Object.hasOwn(songs, id));
  saved = { game: rules.newDigitalGame(names, playable), past: [] };
  keep();
  showBoard('Everyone has one card. Pass the phone to the first player.');
}

function keep(): void {
  saveGame(saved!).catch((error: unknown) => {
    console.error(error);
    $('board-message').textContent = 'This phone could not save the game. Do not close the app.';
  });
}

function continueGame(): void {
  setMode(saved!.game.mode);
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

const songLine = (id: string) => `${songs[id]!.year}, ${songs[id]!.title}`;
const yearOf = (id: string) => songs[id]!.year;

/** Adds a scanned card to the owner's timeline without playing it. */
function takeCard(id: string): void {
  const { game } = saved!;
  const first = purpose === 'first';
  change(first ? rules.giveFirstCard(game, id) : purpose === 'buy' ? rules.buyCard(game, id) : rules.addWonCard(game, id));
  showBoard(`You got ${songLine(id)}.`, id);
}

function endOwnTurn(result: 'correct' | 'wrong'): void {
  if (screen !== 'reveal' || card === null) return;
  const id = card;
  change(rules.finishTurn(saved!.game, id, { result, named: named() }));
  clearReveal();
  if (result === 'wrong') showBoard('The card is discarded.');
  else showBoard('You keep the card.', id);
}

const named = () => $<HTMLInputElement>('named').checked;

/** After the answer: what happened in a digital game, or the question in a game on your own phone. */
function showVerdict(): void {
  const digital = scoring && saved!.game.mode === 'digital';
  $('verdict').hidden = !scoring;
  $('reveal-buttons').hidden = scoring;
  $('verdict-own').hidden = digital;
  $('round-next').hidden = $('outcome').hidden = !digital;
  $<HTMLInputElement>('named').checked = false;
  const who = digital ? `${nameOf(saved!.game, saved!.game.turn)} named` : 'Named';
  $('named-label').textContent = `${who} artist and title (+${NAMING_REWARD})`;
  if (digital) $('outcome').textContent = outcome();
}

// The digital game

async function playNextSong(): Promise<void> {
  const id = rules.topCard(saved!.game);
  if (id === undefined) {
    draw('There are no more songs.');
    return;
  }
  const clip = await songClip(id, 'board');
  if (!clip) return;
  card = id;
  round = newRound();
  drawRound();
  $('place-skip').textContent = `Skip (-${SKIP_COST} token)`;
  $<HTMLButtonElement>('place-skip').disabled = !rules.canPay(saved!.game, saved!.game.turn, SKIP_COST);
  show('place');
  window.scrollTo(0, 0);
  startSong(clip);
}

function drawRound(): void {
  drawPlace({
    songs, game: saved!.game, round,
    onSlot: (slot) => {
      if (!round.locked) round.slot = slot;
      else if (slot !== round.slot) round.challengeSlot = slot;
      drawRound();
    },
    onChallenger: (challenger) => {
      round = { ...round, challenger, challengeSlot: undefined };
      drawRound();
    },
  });
}

function placement(): rules.Placement {
  const { slot, challenger, challengeSlot } = round;
  return { slot: slot!, challenge: challenger === undefined ? undefined : { player: challenger, slot: challengeSlot! } };
}

function outcome(): string {
  const { game } = saved!;
  const result = rules.judge(game, yearOf, placement());
  const challenger = round.challenger === undefined ? '' : nameOf(game, round.challenger);
  const lost = challenger && result !== 'stolen' ? ` ${challenger} loses ${CHALLENGE_COST} token.` : '';
  const name = nameOf(game, game.turn);
  if (result === 'correct') return `${name} is right and keeps the card.${lost}`;
  if (result === 'stolen') return `${name} is wrong. ${challenger} is right and takes the card.`;
  return `${challenger ? `${name} and ${challenger} are both` : `${name} is`} wrong. The card is discarded.${lost}`;
}

function endRound(): void {
  if (screen !== 'reveal' || card === null) return;
  const id = card;
  const message = outcome();
  change(rules.playRound(saved!.game, yearOf, placement(), named()));
  clearReveal();
  showBoard(message, id);
}

function buyFromDeck(): void {
  const { game } = saved!;
  const id = rules.topCard(game);
  if (id === undefined) return;
  change(rules.buyTopCard(game));
  showBoard(`${nameOf(game, game.turn)} got ${songLine(id)}.`, id);
}

// Scan

function scanFor(next: Purpose): void {
  purpose = next;
  showScan();
}

const SCAN_TITLES: Record<Purpose, string> = {
  play: 'Scan a card',
  first: 'Scan your first card',
  buy: `Buy a card for ${FREE_CARD_COST} tokens`,
  won: 'Scan the card you won',
};

function showScan(): void {
  player.unload();
  card = null;
  $('scan-title').textContent = SCAN_TITLES[purpose];
  $('typed-go').textContent = purpose === 'play' ? 'Play' : 'Add';
  $('home-from-scan').textContent = scoring ? 'Back' : 'Home';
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
  if (scoring && rules.holder(saved!.game, id) !== -1) {
    $('scan-message').textContent = 'This card is already in your timeline.';
    return;
  }
  if (adding) {
    takeCard(id);
    return;
  }
  const clip = await songClip(id, 'scan');
  if (!clip) return;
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
  startSong(clip);
}

/** The stored song. If the phone has lost it, the start screen asks for a new import. */
async function songClip(id: string, from: Screen): Promise<ArrayBuffer | undefined> {
  const clip = await loadClip(pack!.version, id).catch(() => undefined);
  if (screen !== from) return undefined;
  if (!clip) {
    scanner.close();
    await refreshPack();
    showSetup();
  }
  return clip;
}

function startSong(clip: ArrayBuffer): void {
  for (const id of ['play', 'place-play']) $(id).textContent = 'Play';
  player.load(clip);
  void player.play();
}

// Playing

function showPlayer(state: PlayerState): void {
  const active = state === 'starting' || state === 'playing';
  $('spinning-record').classList.toggle('spinning', state === 'playing');
  $('play-message').textContent = state === 'blocked' ? 'Tap Play to hear the song.' : '';
  for (const id of ['play', 'place-play']) if (state === 'playing') $(id).textContent = 'Replay';
  for (const id of ['stop', 'place-stop']) $<HTMLButtonElement>(id).disabled = !active;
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
const homeBack = homeBackSvg(import.meta.env.VITE_DEDICATION);
if (homeBack) {
  $('home-record-back').innerHTML = homeBack;
  $('home-record').classList.add('two-sided');
}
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
  startOwnGame();
});
for (const [mode, { name, text }] of Object.entries(MODES)) {
  const title = document.createElement('b');
  title.textContent = name;
  const about = document.createElement('span');
  about.textContent = text;
  $(`mode-${mode}`).append(title, about);
}
$('mode-main').addEventListener('click', () => {
  setMode('main');
  scanFor('play');
});
$('mode-own').addEventListener('click', startOwnGame);
$('mode-digital').addEventListener('click', showPlayers);
$('modes-back').addEventListener('click', goHome);
$('players-back').addEventListener('click', showModes);
$('player-more').addEventListener('click', () => addNameInput().focus());
$('player-less').addEventListener('click', () => {
  nameInputs().at(-1)!.remove();
  limitPlayers();
});
$('players-form').addEventListener('submit', (e) => {
  e.preventDefault();
  startDigitalGame(nameInputs().map((input) => input.value));
});
$('board-scan').addEventListener('click', () => {
  if (saved!.game.mode === 'digital') void playNextSong();
  else scanFor(rules.needsFirstCard(saved!.game) === -1 ? 'play' : 'first');
});
$('board-buy').addEventListener('click', () => (saved!.game.mode === 'digital' ? buyFromDeck() : scanFor('buy')));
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
$('verdict').addEventListener('submit', (e) => e.preventDefault());
for (const result of ['correct', 'wrong'] as const) $(result).addEventListener('click', () => endOwnTurn(result));
$('round-next').addEventListener('click', endRound);
$('place-play').addEventListener('click', () => void player.play());
$('place-stop').addEventListener('click', () => player.stop());
$('place-go').addEventListener('click', () => {
  if (round.locked) return showReveal();
  round.locked = true;
  drawRound();
  window.scrollTo(0, 0);
});
$('place-back').addEventListener('click', () => {
  if (!round.locked) return showBoard();
  round = { ...newRound(), slot: round.slot };
  drawRound();
});
$('place-skip').addEventListener('click', () => {
  change(rules.skipSong(saved!.game));
  showBoard('Song skipped.');
  void playNextSong();
});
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
  // Test versions before the digital mode saved a game of another kind.
  if (found && Object.hasOwn(MODES, found.game.mode) && cards.every((id) => Object.hasOwn(songs, id))) saved = found;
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
