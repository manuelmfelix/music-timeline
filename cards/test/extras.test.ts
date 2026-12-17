import { expect, it } from 'vitest';
import { readCodes, readPdf, readText } from '../src/check.ts';
import { APP_URL, BOX, boxPdf, insertsPdf, TOKEN_GRID, TOKEN_SIZE, tokensPdf } from '../src/extras.ts';

const mm = (points: number) => (points / 72) * 25.4;

it('makes two A4 pages with at least 30 tokens of 3 cm', async () => {
  const pages = await readPdf(await tokensPdf());
  expect(pages).toHaveLength(2);
  expect(mm(pages[0]!.view[2]!)).toBeCloseTo(210);
  expect(TOKEN_SIZE).toBe(30);
  expect(TOKEN_GRID.columns * TOKEN_GRID.rows).toBeGreaterThanOrEqual(30);
});

it('makes an 18 x 8.5 cm box face with the name of the game', async () => {
  const [page] = await readPdf(await boxPdf());
  expect(BOX).toEqual({ width: 180, height: 85 });
  expect(mm(page!.view[2]!)).toBeCloseTo(297);
  expect(await readText(page!)).toContain('Mecoster');
});

it('puts a working app code on the Start here card', async () => {
  const [page] = await readPdf(await insertsPdf({}));
  expect((await readCodes(page!, 300)).map((c) => c.text)).toEqual([APP_URL]);
  expect(await readText(page!)).not.toContain('Everysong');
});

it('adds the dedication and the download code when asked to', async () => {
  const packLink = 'https://example.com/a-long-download-link/audio-pack.zip?with=some&more=text';
  const [page] = await readPdf(await insertsPdf({ name: 'Alex', packLink }));
  expect((await readCodes(page!, 300)).map((c) => c.text).sort()).toEqual([packLink, APP_URL].sort());
  expect(await readText(page!)).toContain('ForAlex');
  const [other] = await readPdf(await insertsPdf({ name: 'Alex', title: 'Para Alex' }));
  expect(await readText(other!)).toContain('ParaAlex');
});
