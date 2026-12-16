/** Reads finished PDFs back, so what is checked is exactly what gets printed. */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createCanvas, type Canvas } from '@napi-rs/canvas';
import { getDocument, type PDFPageProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import { CARD_PREFIX } from '../../app/src/pack.ts';
import type { Card } from './design.ts';

const wasm = readFileSync(createRequire(import.meta.url).resolve('zxing-wasm/reader/zxing_reader.wasm'));
prepareZXingModule({ overrides: { wasmBinary: new Uint8Array(wasm).buffer } });

export async function readPdf(pdf: Uint8Array): Promise<PDFPageProxy[]> {
  const doc = await getDocument({ data: pdf.slice(), verbosity: 0 }).promise;
  return Promise.all(Array.from({ length: doc.numPages }, (_, i) => doc.getPage(i + 1)));
}

export async function render(page: PDFPageProxy, dpi: number): Promise<Canvas> {
  const viewport = page.getViewport({ scale: dpi / 72 });
  const canvas = createCanvas(Math.round(viewport.width), Math.round(viewport.height));
  await page.render({ canvas: canvas as never, viewport }).promise;
  return canvas;
}

export interface FoundCode {
  text: string;
  /** Centre of the code, as a fraction of the page. */
  x: number;
  y: number;
}

export async function readCodes(page: PDFPageProxy, dpi = 150): Promise<FoundCode[]> {
  const canvas = await render(page, dpi);
  const { width, height } = canvas;
  const image = canvas.getContext('2d').getImageData(0, 0, width, height);
  const codes = await readBarcodes({ data: image.data, width, height, colorSpace: 'srgb' } as never, { formats: ['QRCode'], maxNumberOfSymbols: 99 });
  return codes.map(({ text, position: p }) => ({
    text,
    x: (p.topLeft.x + p.bottomRight.x) / 2 / width,
    y: (p.topLeft.y + p.bottomRight.y) / 2 / height,
  }));
}

/** Letters only, because PDF text comes back in pieces with unpredictable spaces. */
const letters = (s: string) => s.replace(/\s+/g, '');

export async function readText(page: PDFPageProxy): Promise<string> {
  const { items } = await page.getTextContent();
  return letters(items.map((i) => ('str' in i ? i.str : '')).join(''));
}

/** Every page pair must scan as its card and carry that card's year, artist and title on the other side. */
export async function checkPrintShopPdf(pdf: Uint8Array, cards: Card[]): Promise<void> {
  const pages = await readPdf(pdf);
  if (pages.length !== cards.length * 2) throw new Error(`The PDF has ${pages.length} pages instead of ${cards.length * 2}.`);
  for (const [i, card] of cards.entries()) {
    const codes = (await readCodes(pages[i * 2]!)).map((c) => c.text);
    if (codes.join() !== CARD_PREFIX + card.id) throw new Error(`Card ${card.id} scans as "${codes.join()}".`);
    const printed = await readText(pages[i * 2 + 1]!);
    const expected = letters(`${card.year}${card.artist.toUpperCase()}${card.title}`);
    if (printed !== expected) throw new Error(`Card ${card.id} has the wrong text: "${printed}" instead of "${expected}".`);
  }
}
