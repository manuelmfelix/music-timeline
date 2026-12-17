/** The rules of section 2 in SPEC.md, for when the app keeps score. Every function returns a new game and leaves the old one as it was. */
import { CHALLENGE_COST, FREE_CARD_COST, NAMING_REWARD, SKIP_COST, START_TOKENS, TOKEN_CAP, WIN_CARDS } from './constants.ts';

/** `digital`: no real cards; the app deals the songs to everyone on one phone. `own`: the phone keeps only its owner's score. */
export type GameMode = 'digital' | 'own';

export interface GamePlayer {
  name: string;
  tokens: number;
  /** Card IDs in the order they were won. `timeline` puts them in order of year. */
  cards: string[];
}

export interface Game {
  mode: GameMode;
  players: GamePlayer[];
  /** Whose turn it is. */
  turn: number;
  /** Only in a digital game: the songs still to come, the next one first. */
  deck: string[];
  discards: string[];
}

export type Result = 'correct' | 'wrong' | 'stolen';

/** How the turn ended, once the card was turned over. */
export interface Verdict {
  /** `stolen`: the player was wrong and the challenger was right. */
  result: Result;
  /** The player said the artist and the title. */
  named: boolean;
  challenger?: number | undefined;
}

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 10;

export const newOwnGame = (): Game => ({ mode: 'own', players: [newPlayer('You')], turn: 0, deck: [], discards: [] });

/** Shuffles the songs and deals one to each player. */
export function newDigitalGame(names: string[], songIds: string[], random = Math.random): Game {
  const deck = shuffle(songIds, random);
  const players = names.map((name, i) => ({ ...newPlayer(name.trim() || `Player ${i + 1}`), cards: [deck[i]!] }));
  return { mode: 'digital', players, turn: 0, deck: deck.slice(names.length), discards: [] };
}

const newPlayer = (name: string): GamePlayer => ({ name, tokens: START_TOKENS, cards: [] });

function shuffle(ids: string[], random: () => number): string[] {
  const deck = [...ids];
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [deck[i], deck[j]] = [deck[j]!, deck[i]!];
  }
  return deck;
}

/** The player who still needs a starting card, or -1. */
export const needsFirstCard = (game: Game): number => game.players.findIndex((p) => p.cards.length === 0);

/** The player with enough cards to win, or -1. */
export const winner = (game: Game): number => game.players.findIndex((p) => p.cards.length >= WIN_CARDS);

/** The player who has this card, or -1. */
export const holder = (game: Game, id: string): number => game.players.findIndex((p) => p.cards.includes(id));

export const canPay = (game: Game, player: number, cost: number): boolean => game.players[player]!.tokens >= cost;

export const timeline = (player: GamePlayer, yearOf: (id: string) => number): string[] =>
  [...player.cards].sort((a, b) => yearOf(a) - yearOf(b));

export function changeTokens(game: Game, player: number, by: number): Game {
  const tokens = Math.min(TOKEN_CAP, Math.max(0, game.players[player]!.tokens + by));
  return withPlayer(game, player, { tokens });
}

export function giveFirstCard(game: Game, id: string): Game {
  return giveCard(game, needsFirstCard(game), id);
}

/** A free card that does not end a turn: one won in a challenge, on the winner's own phone. */
export function addWonCard(game: Game, id: string): Game {
  return giveCard(game, game.turn, id);
}

/** Paying for a card replaces the turn. */
export function buyCard(game: Game, id: string): Game {
  return nextTurn(giveCard(pay(game, game.turn, FREE_CARD_COST), game.turn, id));
}

/** The same player gets another song. */
export function skipSong(game: Game): Game {
  const paid = pay(game, game.turn, SKIP_COST);
  return game.mode === 'digital' ? takeFromDeck(paid, true) : paid;
}

export function finishTurn(game: Game, id: string, { result, named, challenger }: Verdict): Game {
  let next = named ? changeTokens(game, game.turn, NAMING_REWARD) : game;
  if (result === 'stolen') {
    if (challenger === undefined) throw new Error('Only a challenger can take the card.');
    // The token for the challenge is given back, so nothing is paid.
    next = giveCard(next, challenger, id);
  } else {
    if (challenger !== undefined) next = pay(next, challenger, CHALLENGE_COST);
    if (result === 'correct') next = giveCard(next, game.turn, id);
  }
  return nextTurn(next);
}

// The digital game

/** The song that is dealt next. It stays on the deck until the turn ends, so leaving a song does not change it. */
export const topCard = (game: Game): string | undefined => game.deck[0];

/** Slot 0 is before the first card of a timeline, slot 1 after it, and so on. */
export interface Placement {
  slot: number;
  challenge?: { player: number; slot: number } | undefined;
}

/** The same year as a card next to it is also right. */
const fits = (years: number[], slot: number, year: number): boolean =>
  (slot === 0 || years[slot - 1]! <= year) && (slot === years.length || year <= years[slot]!);

export function judge(game: Game, yearOf: (id: string) => number, { slot, challenge }: Placement): Result {
  const years = timeline(game.players[game.turn]!, yearOf).map(yearOf);
  const year = yearOf(topCard(game)!);
  if (fits(years, slot, year)) return 'correct';
  return challenge && fits(years, challenge.slot, year) ? 'stolen' : 'wrong';
}

export function playRound(game: Game, yearOf: (id: string) => number, placement: Placement, named: boolean): Game {
  const result = judge(game, yearOf, placement);
  const next = finishTurn(game, topCard(game)!, { result, named, challenger: placement.challenge?.player });
  return takeFromDeck(next, result === 'wrong');
}

export const buyTopCard = (game: Game): Game => takeFromDeck(buyCard(game, topCard(game)!), false);

function takeFromDeck(game: Game, discard: boolean, random = Math.random): Game {
  const deck = game.deck.slice(1);
  const discards = discard ? [...game.discards, game.deck[0]!] : game.discards;
  return deck.length > 0 ? { ...game, deck, discards } : { ...game, deck: shuffle(discards, random), discards: [] };
}

function withPlayer(game: Game, player: number, change: Partial<GamePlayer>): Game {
  return { ...game, players: game.players.map((p, i) => (i === player ? { ...p, ...change } : p)) };
}

function giveCard(game: Game, player: number, id: string): Game {
  if (holder(game, id) !== -1) throw new Error(`Card ${id} is already in a timeline.`);
  return withPlayer(game, player, { cards: [...game.players[player]!.cards, id] });
}

function pay(game: Game, player: number, cost: number): Game {
  if (!canPay(game, player, cost)) throw new Error('Not enough tokens.');
  return changeTokens(game, player, -cost);
}

const nextTurn = (game: Game): Game => ({ ...game, turn: (game.turn + 1) % game.players.length });

/** A game as it is kept on the phone, with the steps that Undo can take back. */
export interface SavedGame {
  game: Game;
  past: Game[];
}

const UNDO_STEPS = 30;

export const remember = (saved: SavedGame, game: Game): SavedGame => ({ game, past: [...saved.past, saved.game].slice(-UNDO_STEPS) });

export function undo(saved: SavedGame): SavedGame {
  const game = saved.past.at(-1);
  return game ? { game, past: saved.past.slice(0, -1) } : saved;
}
