/** The other printed parts of the game: the tokens and the picture for the lid of the box. Sizes are in mm. */
import { LOGO_PATH } from '../../app/src/logo.ts';
import { DECADE_COLOURS, INK, MUTED, SLEEVE, VINYL } from './design.ts';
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

export const BOX = { width: 200, height: 90 };
const BOX_BLEED = 3;

function drawBoxFace(doc: PDFKit.PDFDocument): void {
  const record = { x: 166, y: 31, radius: 26 };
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
    write(doc, 'bold', `${decade}s`, 12 + age * 15, y + 0.72, 2, SLEEVE, 0.08);
  });

  logoRecord(doc, record.x, record.y, record.radius);

  write(doc, 'year', GAME_NAME, 11, 36, 28, INK);
  write(doc, 'bold', 'SCAN · LISTEN · GUESS THE YEAR', 12.6, 48.5, 4.1, MUTED, 0.2);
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

  const [near, far] = [BOX_BLEED + 0.5, BOX_BLEED + 5.5];
  for (const x of [left, left + BOX.width]) {
    line(doc, x, top - far, x, top - near);
    line(doc, x, top + BOX.height + near, x, top + BOX.height + far);
  }
  for (const y of [top, top + BOX.height]) {
    line(doc, left - far, y, left - near, y);
    line(doc, left + BOX.width + near, y, left + BOX.width + far, y);
  }
  note(doc, `${GAME_NAME} box, ${BOX.width / 10} x ${BOX.height / 10} cm. Print at 100% and cut from mark to mark.`, top - 22, page.width);
  return finish(doc);
}
