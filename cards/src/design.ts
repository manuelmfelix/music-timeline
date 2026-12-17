import { createRequire } from 'node:module';
import QRCode from 'qrcode';
import { CARD_PREFIX } from '../../app/src/pack.ts';
import { fanRecord } from '../../app/src/fan-record.ts';
import { drawFanRecord } from './fan-record.ts';

/** Both sides are drawn on a 300 x 300 grid, the size of the approved samples, and scaled to the real card. */
export const GRID = 300;

export const SLEEVE = '#F3EBDD';
const SLEEVE_LINE = '#E2D7C2';
export const PANEL = '#FBF7EE';
export const INK = '#231F20';
export const MUTED = '#5A5148';
export const VINYL = '#17151A';
const GROOVE = '#34303A';

export const DECADE_COLOURS: Record<number, string> = {
  1950: '#8E1B1B',
  1960: '#8F6A00',
  1970: '#C8581A',
  1980: '#C2255C',
  1990: '#12786B',
  2000: '#1B62B0',
  2010: '#5B3FD6',
  2020: '#3E4A57',
};
const BEFORE_1950 = '#5F3A22';

/** Height of the printed card number: 1.2 mm on a 60 mm card. */
const ID_SIZE = 6;

export function decadeColour(year: number): string {
  const colour = year < 1950 ? BEFORE_1950 : DECADE_COLOURS[Math.floor(year / 10) * 10];
  if (!colour) throw new Error(`There is no card colour for ${year} yet. Add its decade in cards/src/design.ts.`);
  return colour;
}

const fontFile = createRequire(import.meta.url).resolve;
const FONTS = {
  year: fontFile('@fontsource/abril-fatface/files/abril-fatface-latin-400-normal.woff'),
  bold: fontFile('@fontsource/dm-sans/files/dm-sans-latin-700-normal.woff'),
};

export function registerFonts(doc: PDFKit.PDFDocument): void {
  for (const [name, file] of Object.entries(FONTS)) doc.registerFont(name, file);
}

export interface Card {
  id: string;
  year: number;
  artist: string;
  title: string;
}

/** The scan side. It gets the ID only, so nothing on it can give the song away. */
export function drawScanSide(doc: PDFKit.PDFDocument, id: string): void {
  background(doc);
  for (let r = 112; r <= 184; r += 12) doc.circle(150, 150, r).lineWidth(1.5).stroke(SLEEVE_LINE);

  // Scanners need an empty border of four modules around the code, so the panel is sized from it.
  const { modules } = QRCode.create(CARD_PREFIX + id, { errorCorrectionLevel: 'M' });
  const panel = ((modules.size + 8) * 148) / modules.size + 2;
  doc.roundedRect(150 - panel / 2, 150 - panel / 2, panel, panel, 8).lineWidth(1.5).fillAndStroke(PANEL, INK);
  drawQrCode(doc, CARD_PREFIX + id, 76, 76, 148);

  // Only for typing in a damaged card. Too small to read from across the table and remember.
  centred(doc, id, 36, ID_SIZE);
  centred(doc, 'SCAN · LISTEN · GUESS', 273, 10);
}

/** The caller leaves an empty border of four modules around it. */
export function drawQrCode(doc: PDFKit.PDFDocument, value: string, x: number, y: number, size: number): void {
  const { modules } = QRCode.create(value, { errorCorrectionLevel: 'M' });
  const module = size / modules.size;
  for (let row = 0; row < modules.size; row++) {
    for (let col = 0; col < modules.size; col++) {
      if (modules.get(row, col)) doc.rect(x + col * module, y + row * module, module, module);
    }
  }
  doc.fill(VINYL);
}

/** The song side: year, artist and title. */
export function drawSongSide(doc: PDFKit.PDFDocument, card: Card): void {
  const colour = decadeColour(card.year);
  const title = fitText(doc, card.title, 0, [[17, 1], [15, 1], [14, 2], [12, 2], [11, 3]]);
  const artist = fitText(doc, card.artist.toUpperCase(), 0.16, [[11, 1], [9.5, 1], [9.5, 2], [8.5, 2]]);

  // Stacked upwards from the bottom. Longer texts push the year and the record up together.
  const titleTop = 281 - (title.lines.length - 1) * title.lineHeight;
  const artistBottom = titleTop - title.size * 0.72 - 10;
  const artistTop = artistBottom - (artist.lines.length - 1) * artist.lineHeight;
  const yearLine = artistTop - 23;

  background(doc);
  const recordTop = 92 - (235 - yearLine);
  const fan = fanRecord(card.artist);
  if (fan) drawFanRecord(doc, 205, recordTop, fan);
  else record(doc, 205, recordTop, colour);
  text(doc, 'year', String(card.year), 20, yearLine, 56, colour);
  artist.lines.forEach((line, i) => text(doc, 'bold', line, 20, artistTop + i * artist.lineHeight, artist.size, MUTED, 0.16));
  title.lines.forEach((line, i) => text(doc, 'bold', line, 20, titleTop + i * title.lineHeight, title.size, INK));
}

function background(doc: PDFKit.PDFDocument): void {
  // Far larger than the card; the caller clips it to the bleed edge.
  doc.rect(-GRID, -GRID, GRID * 3, GRID * 3).fill(SLEEVE);
}

function record(doc: PDFKit.PDFDocument, x: number, y: number, label: string): void {
  doc.circle(x, y, 105).fill(VINYL);
  for (let r = 56; r <= 96; r += 8) doc.circle(x, y, r).lineWidth(1).stroke(GROOVE);
  doc.save().translate(x - 205, y - 92).lineCap('round').lineWidth(3).strokeOpacity(0.16);
  doc.path('M130 40 A82 82 0 0 1 182 12').stroke('#fff').restore();
  doc.circle(x, y, 38).fill(label);
  doc.save().strokeOpacity(0.35).circle(x, y, 30).lineWidth(1).stroke('#fff').restore();
  doc.circle(x, y, 4).fill(SLEEVE);
}

/** `spacing` is in ems, like CSS letter-spacing. `baseline` is the line the letters stand on. */
function text(doc: PDFKit.PDFDocument, font: keyof typeof FONTS, value: string, x: number, baseline: number, size: number, colour: string, spacing = 0): void {
  doc.font(font).fontSize(size).fillColor(colour);
  doc.text(value, x, baseline, { lineBreak: false, baseline: 'alphabetic', characterSpacing: spacing * size });
}

function centred(doc: PDFKit.PDFDocument, value: string, baseline: number, size: number): void {
  const spacing = 0.22;
  // The space after the last letter is not part of the visible width.
  text(doc, 'bold', value, 150 - (widthOf(doc, value, size, spacing) - spacing * size) / 2, baseline, size, MUTED, spacing);
}

function widthOf(doc: PDFKit.PDFDocument, value: string, size: number, spacing: number): number {
  return doc.font('bold').fontSize(size).widthOfString(value, { characterSpacing: spacing * size });
}

interface FittedText {
  size: number;
  lineHeight: number;
  lines: string[];
}

/** Picks the first size and line count that fits the card. Text is never cut off. */
function fitText(doc: PDFKit.PDFDocument, value: string, spacing: number, options: [size: number, maxLines: number][]): FittedText {
  checkLetters(doc, value);
  for (const [size, maxLines] of options) {
    const fits = (line: string) => widthOf(doc, line, size, spacing) <= GRID - 40;
    const lines = wrap(value.split(/\s+/), fits);
    if (lines.length <= maxLines && lines.every(fits)) return { size, lineHeight: size * 1.22, lines };
  }
  throw new Error(`"${value}" is too long for a card. Shorten it in data/songs.csv.`);
}

function wrap(words: string[], fits: (line: string) => boolean): string[] {
  const lines: string[] = [];
  for (const word of words) {
    const longer = lines.length ? `${lines.at(-1)} ${word}` : word;
    if (lines.length && fits(longer)) lines[lines.length - 1] = longer;
    else lines.push(word);
  }
  return lines;
}

/** A letter that the font lacks would be printed as an empty box. */
function checkLetters(doc: PDFKit.PDFDocument, value: string): void {
  const { font } = (doc.font('bold') as unknown as { _font: { font: { hasGlyphForCodePoint(code: number): boolean } } })._font;
  const missing = [...new Set(value)].filter((c) => !font.hasGlyphForCodePoint(c.codePointAt(0)!));
  if (missing.length) throw new Error(`The card font has no "${missing.join('", "')}", needed for "${value}".`);
}
