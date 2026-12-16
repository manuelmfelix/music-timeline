import { describe, expect, it } from 'vitest';
import { isSuspectAlbum, matchArtist, matchTitle, mentionsLive, normalise } from '../src/text.ts';

describe('normalise', () => {
  it('ignores accents, case, punctuation and a leading "the"', () => {
    expect(normalise('Grândola, Vila Morena')).toBe('grandola vila morena');
    expect(normalise('The Beatles')).toBe(normalise('beatles'));
    expect(normalise('Xutos & Pontapés')).toBe(normalise('Xutos e Pontapés').replace(' e ', ' and '));
    expect(normalise('The The')).toBe('the');
  });
});

describe('matchTitle', () => {
  it.each([
    ['Africa', 'Africa', 'studio'],
    ['Africa', 'Africa (Single Version)', 'studio'],
    ['Get Lucky', 'Get Lucky (feat. Pharrell Williams & Nile Rodgers) [Radio Edit]', 'studio'],
    ['Crazy in Love', 'Crazy In Love (feat. JAY-Z)', 'studio'],
    ['Hey Jude', 'Hey Jude - Remastered 2015', 'remaster'],
    ['Bohemian Rhapsody', 'Bohemian Rhapsody (2011 Remaster)', 'remaster'],
    ['Africa', 'Africa (Live)', 'other'],
    ['Bohemian Rhapsody', 'Bohemian Rhapsody (Live Aid) [2011 Remaster]', 'other'],
    ['Love Story', "Love Story (Taylor's Version)", 'other'],
    ['I Will Survive', 'I Will Survive (Rerecorded)', 'other'],
    ['I Will Survive', 'I Will Survive (Re-Recorded Version)', 'other'],
    ['Chico Fininho', 'Chico Fininho (Ao Vivo)', 'other'],
    ['Take On Me', 'Take On Me (Kygo Remix)', 'other'],
    ['Take On Me', 'Take On Me (Something Nobody Knows)', 'other'],
    ['Rock Around the Clock', '(We’re Gonna) Rock Around the Clock', 'studio'],
    ['Africa', 'Toto Africa', undefined],
    ['Help!', 'Help Me', undefined],
  ])('%s against %s is %s', (wanted, found, result) => {
    expect(matchTitle(wanted, found)).toBe(result);
  });

  it('accepts an addition that was asked for', () => {
    expect(matchTitle('Hallelujah (Live)', 'Hallelujah (Live)')).toBe('studio');
    expect(matchTitle('Hallelujah (Live)', 'Hallelujah')).toBeUndefined();
  });

  it('keeps bracketed words that start a title', () => {
    expect(matchTitle("(I Can't Get No) Satisfaction", "(I Can't Get No) Satisfaction (Mono Version)")).toBe('studio');
  });
});

describe('matchArtist', () => {
  it.each([
    ['Beyoncé', 'Beyoncé featuring Jay-Z', true],
    ['Daft Punk', 'Daft Punk, Pharrell Williams & Nile Rodgers', true],
    ['Bob Marley & The Wailers', 'Bob Marley & The Wailers', true],
    ['Queen', 'Queensrÿche', false],
    ['Toto', 'Weezer', false],
  ])('%s against %s is %s', (wanted, credit, result) => {
    expect(matchArtist(wanted, credit)).toBe(result);
  });
});

it('spots live albums without tripping over titles that contain "live"', () => {
  expect(isSuspectAlbum('Live in Amsterdam (25th Anniversary)')).toBe(true);
  expect(isSuspectAlbum('Ao Vivo no Coliseu')).toBe(true);
  expect(isSuspectAlbum('Live Through This')).toBe(false);
});

it('spots live recordings in MusicBrainz notes and nothing else', () => {
  for (const note of ['single/LP/12″ version', 'US version', 'international mix', '2011 remaster', '']) expect(mentionsLive(note), note).toBe(false);
  for (const note of ['live, 1990-10-05: Le Zénith', 'ao vivo no Coliseu', 'single live version']) expect(mentionsLive(note), note).toBe(true);
});
