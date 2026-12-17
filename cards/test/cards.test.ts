import { describe, expect, it } from 'vitest';
import { checkPrintShopPdf, readCodes, readPdf, readText } from '../src/check.ts';
import { decadeColour } from '../../app/src/record.ts';
import type { Card } from '../src/design.ts';
import { fanRecord } from '../../app/src/fan-record.ts';
import { homeLayout, homePdf, printShopPdf } from '../src/sheets.ts';

/** Years 1950 to 2029, so every decade colour is used. */
const deck = (count: number): Card[] =>
  Array.from({ length: count }, (_, i) => ({ id: String(i + 1).padStart(3, '0'), year: 1950 + ((i * 7) % 80), artist: `Artist ${i + 1}`, title: `Song ${i + 1}` }));
const song = (artist: string, title: string, year = 1984): Card => ({ id: '001', year, artist, title });

describe('print shop PDF', () => {
  it('has a scannable side and a matching song side for every card', async () => {
    const cards = deck(14);
    await checkPrintShopPdf(await printShopPdf(cards, 60), cards);
  });

  it('adds 3 mm around the card and marks where to cut', async () => {
    const pdf = await printShopPdf(deck(1), 60);
    const [page] = await readPdf(pdf);
    expect(page!.view[2]! / 72 * 25.4).toBeCloseTo(66);
    expect(Buffer.from(pdf).toString('latin1')).toContain('/TrimBox');
  });

  it('shows nothing about the song on the scan side', async () => {
    const [a] = await readPdf(await printShopPdf([song('Queen', 'Bohemian Rhapsody', 1975)], 60));
    expect(await readText(a!)).toBe('001SCAN·LISTEN·GUESS');
  });

  it('prints the card number too small to remember', async () => {
    const [a] = await readPdf(await printShopPdf(deck(1), 60));
    const { items } = await a!.getTextContent();
    const number = items.find((i) => 'str' in i && i.str.startsWith('0'));
    if (!number || !('height' in number)) throw new Error('There is no number');
    expect((number.height / 72) * 25.4).toBeLessThan(1.3);
  });

  it('gives the special records the same scan side and text as any other card', async () => {
    const cards = [song('BLACKPINK', 'Pink Venom', 2022), song('The Weeknd, JENNIE & Lily-Rose Depp', 'One of the Girls', 2023)].map((c, i) => ({ ...c, id: `00${i + 1}` }));
    const pdf = await printShopPdf(cards, 60);
    await checkPrintShopPdf(pdf, cards);
    expect(await readText((await readPdf(pdf))[0]!)).toBe('001SCAN·LISTEN·GUESS');
  });

  it('never cuts off long names', async () => {
    const cards = [
      song('Simon & Garfunkel', "The 59th Street Bridge Song (Feelin' Groovy)"),
      song('Crosby, Stills, Nash & Young', 'Sgt. Pepper’s Lonely Hearts Club Band (Reprise) and a Very Long Second Half'),
      song('António Variações', 'É p’ra Amanhã'),
    ].map((c, i) => ({ ...c, id: `00${i + 1}` }));
    await checkPrintShopPdf(await printShopPdf(cards, 60), cards);
  });

  it('refuses what it cannot print properly', async () => {
    await expect((async () => printShopPdf([song('A', 'word '.repeat(60))], 60))()).rejects.toThrow(/too long/);
    await expect((async () => printShopPdf([song('椎名林檎', 'T')], 60))()).rejects.toThrow(/no "椎"/);
  });
});

describe('home PDF', () => {
  it('puts each song side exactly behind its scan side when flipped on the long edge', async () => {
    const cards = deck(14);
    const pages = await readPdf(await homePdf(cards, 60));
    const { columns, rows } = homeLayout(60);
    expect(columns * rows).toBe(12);
    expect(pages).toHaveLength(4);

    let checked = 0;
    for (let sheet = 0; sheet < 2; sheet++) {
      const codes = await readCodes(pages[sheet * 2]!);
      const back = pages[sheet * 2 + 1]!;
      const { items } = await back.getTextContent();
      const [, , width, height] = back.view as [number, number, number, number];
      for (const { text, x, y } of codes) {
        const title = `Song ${Number(text.slice(3))}`;
        const item = items.find((i) => 'str' in i && i.str === title);
        if (!item || !('str' in item)) throw new Error(`${title} is not on the back of its sheet`);
        // Turning the paper over on its long edge mirrors left and right.
        const behind = { x: 1 - item.transform[4] / width, y: 1 - item.transform[5] / height };
        const card = { x: 60 / 210, y: 60 / 297 };
        expect(Math.abs(behind.x - x), title).toBeLessThan(card.x / 2);
        expect(Math.abs(behind.y - y), title).toBeLessThan(card.y / 2);
        checked++;
      }
    }
    expect(checked).toBe(14);
  });
});

it('has a colour for every decade up to now and stops after that', () => {
  const colours = [1948, 1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020].map(decadeColour);
  expect(new Set(colours).size).toBe(9);
  expect(decadeColour(1979)).toBe(decadeColour(1970));
  expect(() => decadeColour(2031)).toThrow(/no card colour/);
});

it('uses the special record for BLACKPINK and JENNIE only', () => {
  expect(fanRecord('BLACKPINK')?.words).toBe('BLACKPINK');
  expect(fanRecord('The Weeknd, JENNIE & Lily-Rose Depp')?.words).toBe('JENNIE');
  expect(fanRecord('The Weeknd')).toBeUndefined();
  expect(fanRecord('P!nk')).toBeUndefined();
});
