/** Draws the score: whose turn it is, the tokens and the timelines. It only reads the game; main.ts changes it. */
import { FREE_CARD_COST, TOKEN_CAP, WIN_CARDS } from './constants.ts';
import { FAN, fanRecord } from './fan-record.ts';
import { canPay, needsFirstCard, timeline, winner, type Game, type SavedGame } from './game.ts';
import type { SongIndex } from './pack.ts';
import { decadeColour, recordSvg } from './record.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export interface BoardView {
  songs: SongIndex;
  saved: SavedGame;
  /** The player whose timeline is open. */
  open: number;
  /** A phone without the songs can only keep score. */
  canPlay: boolean;
  message: string;
  /** The card to point out, just added. */
  newCard?: string | undefined;
  onOpen: (player: number) => void;
}

export const nameOf = (game: Game, player: number): string => (game.mode === 'own' ? 'You' : game.players[player]!.name);

const count = (tokens: number) => `${tokens} ${tokens === 1 ? 'token' : 'tokens'}`;

function heading(game: Game): string {
  const own = game.mode === 'own';
  const won = winner(game);
  if (won !== -1) return own ? 'You win!' : `${nameOf(game, won)} wins!`;
  const first = needsFirstCard(game);
  if (first !== -1) return own ? 'Your first card' : `${nameOf(game, first)}'s first card`;
  return own ? 'Your timeline' : `${nameOf(game, game.turn)}'s turn`;
}

export function drawBoard({ songs, saved, open, canPlay, message, newCard, onOpen }: BoardView): void {
  const { game, past } = saved;
  const own = game.mode === 'own';
  const over = winner(game) !== -1;
  const starting = needsFirstCard(game) !== -1;
  const player = game.players[open]!;

  $('board-title').textContent = heading(game);
  $('board-message').textContent = message;

  $('board-scan').hidden = over || (!starting && !canPlay);
  $('board-scan').textContent = starting ? 'Scan first card' : 'Scan a card';
  $('board-buy').hidden = over || starting;
  $('board-buy').textContent = `Buy a card (${FREE_CARD_COST} tokens)`;
  $<HTMLButtonElement>('board-buy').disabled = !canPay(game, game.turn, FREE_CARD_COST);
  $('board-won').hidden = over || starting || !own;
  $('board-won').classList.toggle('primary', !canPlay);
  $('board-new').hidden = !over;
  $<HTMLButtonElement>('board-undo').disabled = past.length === 0;

  $('board-hint').hidden = !own || over || starting;
  $('board-players').hidden = own;
  $('board-players').replaceChildren(
    ...game.players.map((p, i) => {
      const button = document.createElement('button');
      button.setAttribute('aria-pressed', String(i === open));
      button.classList.toggle('turn', i === game.turn && !over && !starting);
      button.append(span('name', p.name), span('score', `${p.cards.length}/${WIN_CARDS} cards · ${count(p.tokens)}`));
      button.addEventListener('click', () => onOpen(i));
      return button;
    }),
  );

  $('timeline-title').textContent = own ? `${player.cards.length} of ${WIN_CARDS} cards` : `${player.name}'s timeline`;
  $('token-count').textContent = count(player.tokens);
  $<HTMLButtonElement>('token-less').disabled = player.tokens === 0;
  $<HTMLButtonElement>('token-more').disabled = player.tokens === TOKEN_CAP;
  $('timeline').replaceChildren(...timeline(player, (id) => songs[id]!.year).map((id) => row(songs, id, id === newCard)));
}

function row(songs: SongIndex, id: string, isNew: boolean): HTMLElement {
  const { year, artist, title } = songs[id]!;
  const colour = decadeColour(year);
  const item = document.createElement('li');
  item.classList.toggle('new', isNew);
  const record = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  record.setAttribute('viewBox', '-105 -105 210 210');
  record.setAttribute('aria-hidden', 'true');
  record.innerHTML = recordSvg(fanRecord(artist) ? FAN.hotPink : colour);
  const song = span('song', title);
  song.append(span('artist', artist));
  const yearText = span('year', String(year));
  yearText.style.color = colour;
  item.append(record, yearText, song);
  return item;
}

function span(className: string, text: string): HTMLSpanElement {
  const element = document.createElement('span');
  element.className = className;
  element.textContent = text;
  return element;
}
