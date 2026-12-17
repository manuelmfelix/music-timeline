/** The other printed parts of the game: the tokens and the picture for the lid of the box. Sizes are in mm. */
import { LOGO_PATH } from '../../app/src/logo.ts';
import { FAN } from '../../app/src/fan-record.ts';
import { DECADE_COLOURS, VINYL } from '../../app/src/record.ts';
import { drawQrCode, INK, MUTED, PANEL, SLEEVE } from './design.ts';
import { drawFanRecord } from './fan-record.ts';
import { A4, finish, line, newDocument, note, PT } from './sheets.ts';

export const GAME_NAME = 'Mecoster';

/** The record with the logo, as on the app's icon. Its logo is drawn a little bolder, so its thin lines survive printing. */
function logoRecord(doc: PDFKit.PDFDocument, x: number, y: number, radius: number): void {
  doc.save().translate(x, y).scale(radius / 98);
  doc.circle(0, 0, 98).fill(VINYL);
  for (const r of [90, 81, 72]) doc.circle(0, 0, r).lineWidth(1.4).stroke('#4A4550');
  doc.save().strokeOpacity(0.28).lineWidth(5).lineCap('round');
  doc.path('M-72 -38A82 82 0 0 1 -28 -77M72 38A82 82 0 0 1 28 77').stroke('#fff').restore();
  doc.circle(0, 0, 62).fill(SLEEVE);
  doc.scale(0.081).path(LOGO_PATH).lineWidth(radius < 20 ? 5 : 2).lineJoin('round').fillAndStroke(VINYL, VINYL);
  doc.restore();
}

// Tokens

export const TOKEN_SIZE = 30;
const TOKEN_BLEED = 2;
export const TOKEN_GRID = { columns: 5, rows: 7 };

/** Two equal A4 pages, so the sheet can be printed on one side or on both. */
export function tokensPdf(): Promise<Uint8Array> {
  const doc = newDocument(`${GAME_NAME} tokens`);
  const { columns, rows } = TOKEN_GRID;
  const step = TOKEN_SIZE + 2 * TOKEN_BLEED;
  // Centred on the page, so the back lines up with the front however the paper is turned.
  const left = (A4.width - (columns - 1) * step) / 2;
  const top = (A4.height - (rows - 1) * step) / 2;
  for (const side of ['Page 1', 'Page 2 (only for double-sided printing)']) {
    doc.addPage({ size: [A4.width * PT, A4.height * PT], margin: 0 });
    note(doc, `${GAME_NAME} tokens, ${TOKEN_SIZE / 10} cm. ${side}. Print at 100%. Cut on the thin light circle.`, 12);
    doc.save().scale(PT);
    for (let i = 0; i < columns * rows; i++) {
      const [x, y] = [left + (i % columns) * step, top + Math.floor(i / columns) * step];
      doc.circle(x, y, TOKEN_SIZE / 2 + TOKEN_BLEED).fill(VINYL);
      logoRecord(doc, x, y, TOKEN_SIZE / 2);
      doc.circle(x, y, TOKEN_SIZE / 2).lineWidth(0.15).stroke('#8A7A62');
    }
    doc.restore();
    note(doc, 'The line must be 50 mm long. If it is not, the print was scaled.', A4.height - 14);
    line(doc, A4.width / 2 - 25, A4.height - 16, A4.width / 2 + 25, A4.height - 16);
  }
  return finish(doc);
}

// Box

export const BOX = { width: 180, height: 85 };
const BOX_BLEED = 3;

function drawBoxFace(doc: PDFKit.PDFDocument): void {
  const record = { x: 148, y: 29, radius: 24 };
  doc.rect(-BOX_BLEED, -BOX_BLEED, BOX.width + 2 * BOX_BLEED, BOX.height + 2 * BOX_BLEED).fill(SLEEVE);

  // One stripe per decade: a timeline that runs in from the left and turns around the record.
  const stripe = 2.7;
  const gap = 0.45;
  const decades = Object.entries(DECADE_COLOURS).sort(([a], [b]) => Number(b) - Number(a));
  decades.forEach(([decade, colour], i) => {
    const r = record.radius + 3.2 + stripe / 2 + i * (stripe + gap);
    const y = record.y + r;
    doc.path(`M-10 ${y}H${record.x}A${r} ${r} 0 0 0 ${record.x + r} ${record.y}V-10`).lineWidth(stripe).stroke(colour);
    const age = decades.length - 1 - i;
    write(doc, 'bold', `${decade}s`, 11 + age * 14, y + 0.72, 2, SLEEVE, 0.08);
  });

  logoRecord(doc, record.x, record.y, record.radius);

  write(doc, 'year', GAME_NAME, 10, 33, 25.5, INK);
  write(doc, 'bold', 'SCAN · LISTEN · GUESS THE YEAR', 11.5, 45, 3.8, MUTED, 0.2);
}

function write(doc: PDFKit.PDFDocument, font: 'year' | 'bold', value: string, x: number, baseline: number, size: number, colour: string, spacing = 0): void {
  doc.font(font).fontSize(size).fillColor(colour);
  doc.text(value, x, baseline, { lineBreak: false, baseline: 'alphabetic', characterSpacing: spacing * size });
}

/** The lid picture on a landscape A4 page, with cutting marks. */
export function boxPdf(): Promise<Uint8Array> {
  const doc = newDocument(`${GAME_NAME} box`);
  const page = { width: A4.height, height: A4.width };
  const left = (page.width - BOX.width) / 2;
  const top = (page.height - BOX.height) / 2;
  doc.addPage({ size: [page.width * PT, page.height * PT], margin: 0 });
  doc.save().scale(PT).translate(left, top);
  doc.rect(-BOX_BLEED, -BOX_BLEED, BOX.width + 2 * BOX_BLEED, BOX.height + 2 * BOX_BLEED).clip();
  drawBoxFace(doc);
  doc.restore();

  cuttingMarks(doc, left, top, BOX);
  note(doc, `${GAME_NAME} box, ${BOX.width / 10} x ${BOX.height / 10} cm. Print at 100% and cut from mark to mark.`, top - 22, page.width);
  return finish(doc);
}

function cuttingMarks(doc: PDFKit.PDFDocument, left: number, top: number, { width, height }: { width: number; height: number }): void {
  const [near, far] = [BOX_BLEED + 0.5, BOX_BLEED + 5.5];
  for (const x of [left, left + width]) {
    line(doc, x, top - far, x, top - near);
    line(doc, x, top + height + near, x, top + height + far);
  }
  for (const y of [top, top + height]) {
    line(doc, left - far, y, left - near, y);
    line(doc, left + width + near, y, left + width + far, y);
  }
}

// Inside the box

/** The inside of the box is slightly narrower than its face. */
export const INSERT = { width: 178, height: 85 };
export const APP_URL = 'https://manuelmfelix.github.io/music-timeline/';

export interface Inserts {
  /** Who the game is for. It stays out of the repository, which is public. */
  name?: string;
  /** The large text of the dedication, "For NAME" unless given. */
  title?: string;
  /** Where to download audio-pack.zip. Also never in the repository. */
  packLink?: string;
}

/** One A4 page: the Start here card and, when there is a name, the dedication for the inside of the lid. */
export function insertsPdf({ name, title, packLink }: Inserts): Promise<Uint8Array> {
  const doc = newDocument(`${GAME_NAME} box inserts`);
  doc.addPage({ size: [A4.width * PT, A4.height * PT], margin: 0 });
  note(doc, `${GAME_NAME}, inside of the box, ${INSERT.width / 10} x ${INSERT.height / 10} cm each. Print at 100% and cut from mark to mark.`, 14);
  const left = (A4.width - INSERT.width) / 2;
  const parts = [(): void => drawStartCard(doc, packLink), ...(name ? [(): void => drawDedication(doc, name, title ?? `For ${name}`)] : [])];
  parts.forEach((draw, i) => {
    const top = 40 + i * (INSERT.height + 35);
    doc.save().scale(PT).translate(left, top);
    doc.rect(-BOX_BLEED, -BOX_BLEED, INSERT.width + 2 * BOX_BLEED, INSERT.height + 2 * BOX_BLEED).clip();
    doc.rect(-BOX_BLEED, -BOX_BLEED, INSERT.width + 2 * BOX_BLEED, INSERT.height + 2 * BOX_BLEED).fill(SLEEVE);
    draw();
    doc.restore();
    cuttingMarks(doc, left, top, INSERT);
  });
  return finish(doc);
}

/** The box face in black and pink. There is room under the text to sign by hand. */
function drawDedication(doc: PDFKit.PDFDocument, name: string, title: string): void {
  const record = { x: 145, y: 33, radius: 25 };
  const [stripe, gap] = [2.7, 0.45];
  [FAN.vinyl, FAN.hotPink, FAN.pink, FAN.palePink].forEach((colour, i) => {
    const r = record.radius + 3.2 + stripe / 2 + i * (stripe + gap);
    doc.path(`M-10 ${record.y + r}H${record.x}A${r} ${r} 0 0 0 ${record.x + r} ${record.y}V-10`).lineWidth(stripe).stroke(colour);
  });
  doc.save().translate(record.x, record.y).scale(record.radius / 105);
  drawFanRecord(doc, 0, 0, { words: name.toUpperCase(), centre: 'heart' });
  doc.restore();

  const size = Math.min(21, (21 * 102) / doc.font('year').fontSize(21).widthOfString(title));
  write(doc, 'year', title, 11, 31, size, INK);
  write(doc, 'bold', 'Every song takes us back to a year.', 12, 42, 4.2, MUTED);
  write(doc, 'bold', "Here's to all the ones still to come.", 12, 48, 4.2, MUTED);
}

function drawStartCard(doc: PDFKit.PDFDocument, packLink?: string): void {
  write(doc, 'year', 'Start here', 10, 18, 12, INK);
  const steps = [
    "Scan the app code with your phone's camera and open the link.",
    'Add it to your Home Screen. iPhone, in Safari: Share, then Add to Home Screen. Android, in Chrome: menu, then Install app.',
    'Open Mecoster from its new icon.',
    packLink ? 'Scan the songs code and save the zip file. Do not unzip it.' : 'Ask us for the songs file (audio-pack.zip). Do not unzip it.',
    'Tap Import audio pack, choose that file, then tap Start.',
  ];
  const textWidth = packLink ? 73 : 110;
  let y = 24;
  steps.forEach((step, i) => {
    write(doc, 'bold', String(i + 1), 10, y + 2.9, 4.2, FAN.hotPink);
    doc.font('bold').fontSize(3.2).fillColor(INK).text(step, 16, y, { width: textWidth, lineGap: 0.2 });
    y = doc.y + 1.3;
  });
  doc.font('bold').fontSize(2.8).fillColor(MUTED);
  doc.text('You only do this once, with internet. After that, one phone is enough for everyone. For the rules, tap How to play.', 10, 75.5, { width: INSERT.width - 20 });

  const codes: [string, string][] = [['THE APP', APP_URL], ...(packLink ? [['THE SONGS', packLink] as [string, string]] : [])];
  codes.forEach(([label, value], i) => {
    const side = 36;
    const x = INSERT.width - 10 - (codes.length - i) * side - (codes.length - 1 - i) * 4;
    doc.roundedRect(x, 21, side, side, 2).lineWidth(0.3).fillAndStroke(PANEL, INK);
    drawQrCode(doc, value, x + 4, 25, side - 8);
    write(doc, 'bold', label, x + 0.5, 63, 3, MUTED, 0.2);
  });
}
