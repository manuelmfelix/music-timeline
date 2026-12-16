import { describe, expect, it } from 'vitest';
import { cardProblem, parseCard, parseTypedId, RepeatFilter } from '../src/cards.ts';

describe('card IDs', () => {
  it('reads our cards and ignores every other code', () => {
    expect(parseCard('hg:042')).toBe('042');
    for (const other of ['042', 'hg:42', 'hg:0421', 'HG:042', 'hg:04a', 'https://example.com/hg:042', 'hg:042 ', '']) {
      expect(parseCard(other), other).toBeNull();
    }
  });

  it('accepts typed numbers with or without leading zeros', () => {
    expect(parseTypedId('042')).toBe('042');
    expect(parseTypedId(' 7 ')).toBe('007');
    expect(parseTypedId('hg:120')).toBe('120');
    for (const bad of ['', '1234', 'abc', '4 2', '-1']) expect(parseTypedId(bad), bad).toBeNull();
  });

  it('says what has to be updated', () => {
    const songs = { '001': { year: 1984, artist: 'A', title: 'T' }, '002': { year: 1992, artist: 'A', title: 'T' } };
    const audio = new Set(['001', '003']);
    expect(cardProblem('001', songs, audio)).toBeNull();
    expect(cardProblem('002', songs, audio)).toBe('update-pack');
    expect(cardProblem('003', songs, audio)).toBe('update-app');
  });
});

describe('repeated scans', () => {
  it('ignores the same card while it stays in view', () => {
    const filter = new RepeatFilter(1000);
    expect(filter.accept('001', 0)).toBe(true);
    expect(filter.accept('001', 900)).toBe(false);
    expect(filter.accept('001', 1800)).toBe(false);
    expect(filter.accept('001', 2801)).toBe(true);
  });

  it('accepts another card at once', () => {
    const filter = new RepeatFilter(1000);
    filter.accept('001', 0);
    expect(filter.accept('002', 10)).toBe(true);
  });

  it('does not restart the last song when the camera comes back still pointing at it', () => {
    const filter = new RepeatFilter(1000);
    filter.accept('001', 0);
    filter.resume(40_000);
    expect(filter.accept('001', 40_100)).toBe(false);
  });
});
