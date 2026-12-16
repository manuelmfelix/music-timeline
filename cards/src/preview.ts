import { createCanvas } from '@napi-rs/canvas';
import { readPdf, render } from './check.ts';
import { printShopPdf } from './sheets.ts';
import type { Card } from './design.ts';

const SIDE = 420;
const GAP = 32;

/** The first scan side and one song side per decade, cut to size, on one picture. */
export async function previewPng(cards: Card[], size: number): Promise<Buffer> {
  const byDecade = new Map(cards.map((c) => [Math.floor(c.year / 10), c] as const).reverse());
  const chosen = [...byDecade.values()].sort((a, b) => a.year - b.year);
  const pages = await readPdf(await printShopPdf(chosen, size));
  const sides = [pages[0]!, ...pages.filter((_, i) => i % 2 === 1)];
  const columns = Math.min(3, sides.length);
  const rows = Math.ceil(sides.length / columns);
  const sheet = createCanvas(columns * (SIDE + GAP) + GAP, rows * (SIDE + GAP) + GAP);
  const ctx = sheet.getContext('2d');
  ctx.fillStyle = '#CFC8BB';
  ctx.fillRect(0, 0, sheet.width, sheet.height);
  for (const [i, page] of sides.entries()) {
    const picture = await render(page, 300);
    const bleed = (picture.width * (1 - size / ((page.view[2]! / 72) * 25.4))) / 2;
    const trimmed = picture.width - 2 * bleed;
    const [x, y] = [GAP + (i % columns) * (SIDE + GAP), GAP + Math.floor(i / columns) * (SIDE + GAP)];
    ctx.drawImage(picture, bleed, bleed, trimmed, trimmed, x, y, SIDE, SIDE);
  }
  return sheet.toBuffer('image/png');
}
