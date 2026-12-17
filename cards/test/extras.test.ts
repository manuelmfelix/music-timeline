import { expect, it } from 'vitest';
import { readPdf, readText } from '../src/check.ts';
import { BOX, boxPdf, TOKEN_GRID, TOKEN_SIZE, tokensPdf } from '../src/extras.ts';

const mm = (points: number) => (points / 72) * 25.4;

it('makes two A4 pages with at least 30 tokens of 3 cm', async () => {
  const pages = await readPdf(await tokensPdf());
  expect(pages).toHaveLength(2);
  expect(mm(pages[0]!.view[2]!)).toBeCloseTo(210);
  expect(TOKEN_SIZE).toBe(30);
  expect(TOKEN_GRID.columns * TOKEN_GRID.rows).toBeGreaterThanOrEqual(30);
});

it('makes a 20 x 9 cm box face with the name of the game', async () => {
  const [page] = await readPdf(await boxPdf());
  expect(BOX).toEqual({ width: 200, height: 90 });
  expect(mm(page!.view[2]!)).toBeCloseTo(297);
  expect(await readText(page!)).toContain('Mecoster');
});
