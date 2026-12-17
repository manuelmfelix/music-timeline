/** Draws the round of a digital game: the places in the timeline, and who challenges. main.ts keeps the choices. */
import { timelineRow } from './board.ts';
import { CHALLENGE_COST } from './constants.ts';
import { canPay, timeline, type Game } from './game.ts';
import type { SongIndex } from './pack.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export interface Round {
  slot: number | undefined;
  /** The player has decided, and the others may challenge. */
  locked: boolean;
  challenger: number | undefined;
  challengeSlot: number | undefined;
}

export const newRound = (): Round => ({ slot: undefined, locked: false, challenger: undefined, challengeSlot: undefined });

/** The other players, from the next one on: the order in which they may challenge. */
const others = (game: Game) => game.players.slice(1).map((_, i) => (game.turn + i + 1) % game.players.length);

interface PlaceView {
  songs: SongIndex;
  game: Game;
  round: Round;
  onSlot: (slot: number) => void;
  onChallenger: (player: number | undefined) => void;
}

export function drawPlace({ songs, game, round, onSlot, onChallenger }: PlaceView): void {
  const { slot, locked, challenger, challengeSlot } = round;
  const name = (i: number) => game.players[i]!.name;

  $('place-title').textContent = locked ? 'Any challenge?' : `${name(game.turn)}, where does it go?`;
  $('place-help').textContent = !locked
    ? 'Tap the place in your timeline.'
    : challenger === undefined
      ? `${name(game.turn)}, say the artist and title now if you know them. ${name(others(game)[0]!)} decides first.`
      : `${name(challenger)}, tap the right place. If you are wrong, you lose ${CHALLENGE_COST} token.`;

  $('challengers').hidden = !locked;
  $('challengers').replaceChildren(
    choice('Nobody', challenger === undefined, () => onChallenger(undefined)),
    ...others(game).map((i) => {
      const button = choice(name(i), i === challenger, () => onChallenger(i));
      button.disabled = !canPay(game, i, CHALLENGE_COST);
      return button;
    }),
  );

  const cards = timeline(game.players[game.turn]!, (id) => songs[id]!.year);
  const place = (i: number) => {
    const item = document.createElement('li');
    item.className = 'slot';
    const mine = i === slot;
    const theirs = challenger !== undefined && i === challengeSlot;
    const button = choice(mine ? name(game.turn) : theirs ? name(challenger) : 'Here', mine || theirs, () => onSlot(i));
    button.classList.toggle('challenge', theirs);
    // Once the player has decided, only a challenger can choose, and only another place.
    button.disabled = locked && !mine && challenger === undefined;
    if (!mine && !theirs) button.setAttribute('aria-label', placeName(i, cards, songs));
    item.append(button);
    return item;
  };
  $('slots').replaceChildren(...cards.flatMap((id, i) => [place(i), timelineRow(songs, id)]), place(cards.length));

  $('place-go').textContent = locked ? 'Show the answer' : 'Place it here';
  $<HTMLButtonElement>('place-go').disabled = slot === undefined || (challenger !== undefined && challengeSlot === undefined);
  $('place-back').textContent = locked ? 'Change the place' : 'Back';
  $('place-skip').hidden = locked;
}

function placeName(slot: number, cards: string[], songs: SongIndex): string {
  const year = (id: string | undefined) => (id === undefined ? undefined : songs[id]!.year);
  const [before, after] = [year(cards[slot - 1]), year(cards[slot])];
  if (before === undefined) return `Before ${after}`;
  return after === undefined ? `After ${before}` : `Between ${before} and ${after}`;
}

function choice(text: string, pressed: boolean, onClick: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.textContent = text;
  button.setAttribute('aria-pressed', String(pressed));
  button.addEventListener('click', onClick);
  return button;
}
