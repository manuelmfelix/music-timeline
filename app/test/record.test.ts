import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { decadeColour, recordSvg } from '../src/record.ts';

it('draws the label in the colour of the decade', () => {
  expect(recordSvg(decadeColour(1985))).toContain('#C2255C');
  expect(recordSvg(decadeColour(1994))).toContain('#12786B');
});

it('has a colour for every song in the app', () => {
  const songs: Record<string, { year: number }> = JSON.parse(readFileSync(new URL('../public/songs.json', import.meta.url), 'utf8'));
  for (const { year } of Object.values(songs)) expect(decadeColour(year)).toMatch(/^#/);
});
