import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { FREE_CARD_COST, START_TOKENS, TOKEN_CAP, WIN_CARDS } from '../src/constants.ts';
import * as g from '../src/game.ts';
import { loadGame, saveGame } from '../src/store.ts';

/** Leaves the songs in their order. */
const unshuffled = () => 0.999;
/** Ana, Rui and Eva have cards 001, 002 and 003. It is Ana's turn, and 010 is the next song. */
const started = () => g.newDigitalGame(['Ana', 'Rui', 'Eva'], ['001', '002', '003', '010', '011', '012'], unshuffled);
const tokens = (game: g.Game) => game.players.map((p) => p.tokens);
const cards = (game: g.Game) => game.players.map((p) => p.cards.length);

describe('starting', () => {
  it('a digital game deals one card each and names the nameless', () => {
    const game = g.newDigitalGame(['Ana ', ' '], ['001', '002', '003'], unshuffled);
    expect(game.players.map((p) => [p.name, p.tokens, p.cards])).toEqual([['Ana', START_TOKENS, ['001']], ['Player 2', START_TOKENS, ['002']]]);
    expect([g.topCard(game), g.needsFirstCard(game)]).toEqual(['003', -1]);
  });
  it('shuffles without losing a song', () => {
    const ids = Array.from({ length: 200 }, (_, i) => String(i + 1).padStart(3, '0'));
    const { players, deck } = g.newDigitalGame(['Ana', 'Rui'], ids);
    const dealt = [...players.flatMap((p) => p.cards), ...deck];
    expect([...dealt].sort()).toEqual(ids);
    expect(dealt).not.toEqual(ids);
  });
  it('a game on your own phone asks for the first card', () => {
    expect(g.needsFirstCard(g.newOwnGame())).toBe(0);
    expect(g.needsFirstCard(g.giveFirstCard(g.newOwnGame(), '001'))).toBe(-1);
  });
});

describe('the end of a turn', () => {
  const end = (verdict: g.Verdict) => g.finishTurn(started(), '010', verdict);

  it('correct, no challenge: the player keeps the card', () => {
    const game = end({ result: 'correct', named: false });
    expect([cards(game), tokens(game), game.turn]).toEqual([[2, 1, 1], [2, 2, 2], 1]);
  });
  it('correct and challenged: the player keeps the card and the challenger loses a token', () => {
    const game = end({ result: 'correct', named: false, challenger: 2 });
    expect([cards(game), tokens(game)]).toEqual([[2, 1, 1], [2, 2, 1]]);
  });
  it('wrong, and the challenger is right: the challenger takes the card and keeps the token', () => {
    const game = end({ result: 'stolen', named: false, challenger: 2 });
    expect([cards(game), tokens(game), game.turn]).toEqual([[1, 1, 2], [2, 2, 2], 1]);
  });
  it('both wrong: nobody gets the card and the challenger loses a token', () => {
    const game = end({ result: 'wrong', named: false, challenger: 1 });
    expect([cards(game), tokens(game)]).toEqual([[1, 1, 1], [2, 1, 2]]);
  });
  it('wrong, no challenge: the card is discarded', () => {
    expect(cards(end({ result: 'wrong', named: false }))).toEqual([1, 1, 1]);
  });
  it('naming the song earns a token even when the placement is wrong, up to the cap', () => {
    expect(tokens(end({ result: 'wrong', named: true }))).toEqual([3, 2, 2]);
    const full = g.changeTokens(started(), 0, 99);
    expect(tokens(g.finishTurn(full, '010', { result: 'correct', named: true }))[0]).toBe(TOKEN_CAP);
  });
  it('goes back to the first player after the last', () => {
    expect(g.finishTurn({ ...started(), turn: 2 }, '010', { result: 'wrong', named: false }).turn).toBe(0);
  });
});

describe('a digital round', () => {
  // Ana's timeline is 1970, 1985, 1985, 1999.
  const years: Record<string, number> = { '001': 1970, '002': 1950, '003': 2020, '020': 1985, '021': 1985, '022': 1999, '010': 1985 };
  const yearOf = (id: string) => years[id]!;
  const ready = (): g.Game => ['020', '021', '022'].reduce(g.addWonCard, started());
  const right = (year: number) => {
    years['010'] = year;
    return [0, 1, 2, 3, 4].filter((slot) => g.judge(ready(), yearOf, { slot }) === 'correct');
  };

  it('accepts exactly the places where the year fits', () => {
    expect(right(1960)).toEqual([0]);
    expect(right(1980)).toEqual([1]);
    expect(right(1990)).toEqual([3]);
    expect(right(2022)).toEqual([4]);
  });
  it('accepts every place next to the same year', () => {
    expect(right(1970)).toEqual([0, 1]);
    expect(right(1985)).toEqual([1, 2, 3]);
  });
  it('gives the card to the player, the challenger or nobody, and moves on to the next song', () => {
    years['010'] = 1990;
    const play = (slot: number, challenge?: { player: number; slot: number }) => g.playRound(ready(), yearOf, { slot, challenge }, false);
    expect(g.holder(play(3, { player: 1, slot: 2 }), '010')).toBe(0);
    expect(g.holder(play(2, { player: 1, slot: 3 }), '010')).toBe(1);
    const nobody = play(2, { player: 1, slot: 4 });
    expect([g.holder(nobody, '010'), nobody.discards, g.topCard(nobody), nobody.turn, tokens(nobody)]).toEqual([-1, ['010'], '011', 1, [2, 1, 2]]);
  });
  it('a skipped song is discarded, a bought one is kept', () => {
    const skipped = g.skipSong(started());
    expect([skipped.discards, g.topCard(skipped), skipped.turn]).toEqual([['010'], '011', 0]);
    const bought = g.buyTopCard(g.changeTokens(started(), 0, 1));
    expect([g.holder(bought, '010'), bought.discards, g.topCard(bought), bought.turn]).toEqual([0, [], '011', 1]);
  });
  it('shuffles the discards when the deck runs out', () => {
    const last: g.Game = { ...started(), deck: ['012'], discards: ['010', '011'] };
    const next = g.skipSong(last);
    expect([[...next.deck].sort(), next.discards]).toEqual([['010', '011', '012'], []]);
  });
});

describe('tokens', () => {
  it('a skip costs one and stays with the same player', () => {
    const game = g.skipSong(started());
    expect([tokens(game), game.turn]).toEqual([[1, 2, 2], 0]);
  });
  it('a card can be bought with enough tokens, and that is the turn', () => {
    expect(() => g.buyCard(started(), '010')).toThrow(/tokens/);
    const game = g.buyCard(g.changeTokens(started(), 0, FREE_CARD_COST - START_TOKENS), '010');
    expect([cards(game), tokens(game), game.turn]).toEqual([[2, 1, 1], [0, 2, 2], 1]);
  });
  it('never go below zero by hand, and a player with none cannot challenge', () => {
    const broke = g.changeTokens(started(), 1, -9);
    expect(tokens(broke)).toEqual([2, 0, 2]);
    expect(() => g.finishTurn(broke, '010', { result: 'wrong', named: false, challenger: 1 })).toThrow(/tokens/);
  });
});

it('keeps a card in one timeline only', () => {
  expect(g.holder(started(), '002')).toBe(1);
  expect(() => g.finishTurn(started(), '002', { result: 'correct', named: false })).toThrow(/already/);
});

it('puts a timeline in order of year', () => {
  const years: Record<string, number> = { '001': 1999, '002': 1970, '003': 1985 };
  expect(g.timeline({ name: 'Ana', tokens: 0, cards: ['001', '002', '003'] }, (id) => years[id]!)).toEqual(['002', '003', '001']);
});

it('is won with enough cards, also when the last one is stolen', () => {
  let game = started();
  for (let i = 1; i < WIN_CARDS - 1; i++) game = g.addWonCard({ ...game, turn: 2 }, String(100 + i));
  expect(g.winner(game)).toBe(-1);
  expect(g.winner(g.finishTurn({ ...game, turn: 0 }, '200', { result: 'stolen', named: false, challenger: 2 }))).toBe(2);
});

it('can be taken back step by step, and is still there after closing the app', async () => {
  expect(await loadGame()).toBeUndefined();
  const start: g.SavedGame = { game: started(), past: [] };
  const later = g.remember(g.remember(start, g.skipSong(start.game)), g.finishTurn(start.game, '010', { result: 'wrong', named: false }));
  await saveGame(later);
  const loaded = (await loadGame())!;
  expect(loaded).toEqual(later);
  expect(g.undo(g.undo(loaded))).toEqual(start);
  expect(g.undo(start)).toBe(start);
});
