import PDFDocument from 'pdfkit';
import { drawScanSide, drawSongSide, GRID, registerFonts, type Card } from './design.ts';

export const PT = 72 / 25.4;
export const A4 = { width: 210, height: 297 };
/** Print shops ask for 3 mm of extra background around the card. At home 2 mm leaves more room on the page. */
const SHOP_BLEED = 3;
const HOME_BLEED = 2;
/** Most home printers cannot print closer than about 4 mm to the paper edge. */
const HOME_MARGIN = 9;

export function newDocument(title = 'Cards'): PDFKit.PDFDocument {
  const doc = new PDFDocument({ autoFirstPage: false, info: { Title: title } });
  registerFonts(doc);
  return doc;
}

export async function finish(doc: PDFKit.PDFDocument): Promise<Uint8Array> {
  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<void>((resolve, reject) => doc.on('end', resolve).on('error', reject));
  doc.end();
  await done;
  return new Uint8Array(Buffer.concat(chunks));
}

/** Draws one side with its top left trim corner at (x, y), in mm, and its background reaching into the bleed. */
function place(doc: PDFKit.PDFDocument, x: number, y: number, size: number, bleed: number, draw: () => void): void {
  doc.save();
  doc.rect((x - bleed) * PT, (y - bleed) * PT, (size + 2 * bleed) * PT, (size + 2 * bleed) * PT).clip();
  doc.translate(x * PT, y * PT).scale((size * PT) / GRID);
  draw();
  doc.restore();
}

/** One card side per page: scan side, song side, scan side, song side. The page includes the bleed. */
export function printShopPdf(cards: Card[], size: number): Promise<Uint8Array> {
  const doc = newDocument();
  const page = (size + 2 * SHOP_BLEED) * PT;
  const trim = [SHOP_BLEED * PT, SHOP_BLEED * PT, page - SHOP_BLEED * PT, page - SHOP_BLEED * PT];
  for (const card of cards) {
    for (const draw of [() => drawScanSide(doc, card.id), () => drawSongSide(doc, card)]) {
      doc.addPage({ size: [page, page], margin: 0 });
      Object.assign(doc.page.dictionary.data, { TrimBox: trim, BleedBox: [0, 0, page, page] });
      place(doc, SHOP_BLEED, SHOP_BLEED, size, SHOP_BLEED, draw);
    }
  }
  return finish(doc);
}

export function homeLayout(size: number) {
  const step = size + 2 * HOME_BLEED;
  const fit = (length: number) => Math.floor((length - 2 * HOME_MARGIN) / step);
  const columns = fit(A4.width);
  const rows = fit(A4.height - 2 * HOME_MARGIN); // Leaves room for the notes above and below.
  if (columns < 1 || rows < 1) throw new Error(`A card of ${size} mm does not fit on A4.`);
  const start = (length: number, count: number) => (length - (count * step - 2 * HOME_BLEED)) / 2;
  return { columns, rows, step, left: start(A4.width, columns), top: start(A4.height, rows) };
}

/**
 * A4 sheets for double-sided printing, flipped on the long edge: a page of scan sides, then a page
 * with their song sides. That page has its columns in reverse order, because the paper is turned over.
 */
export function homePdf(cards: Card[], size: number): Promise<Uint8Array> {
  const doc = newDocument();
  const { columns, rows, step, left, top } = homeLayout(size);
  const perSheet = columns * rows;
  const sheets = Math.ceil(cards.length / perSheet);
  for (let sheet = 0; sheet < sheets; sheet++) {
    const onSheet = cards.slice(sheet * perSheet, (sheet + 1) * perSheet);
    for (const side of ['scan', 'song'] as const) {
      doc.addPage({ size: [A4.width * PT, A4.height * PT], margin: 0 });
      onSheet.forEach((card, i) => {
        const column = side === 'scan' ? i % columns : columns - 1 - (i % columns);
        place(doc, left + column * step, top + Math.floor(i / columns) * step, size, HOME_BLEED, () =>
          side === 'scan' ? drawScanSide(doc, card.id) : drawSongSide(doc, card),
        );
      });
      cropMarks(doc, size);
      note(doc, `Sheet ${sheet + 1} of ${sheets}, ${side} side. Print at 100%, double-sided, flip on the long edge.`, 6);
      if (side === 'scan') {
        note(doc, 'The line must be 50 mm long. If it is not, the print was scaled.', A4.height - 9);
        line(doc, A4.width / 2 - 25, A4.height - 11, A4.width / 2 + 25, A4.height - 11);
      }
    }
  }
  return finish(doc);
}

/** Short lines in the page margins. Cutting from mark to mark follows the card edges. */
function cropMarks(doc: PDFKit.PDFDocument, size: number): void {
  const { columns, rows, step, left, top } = homeLayout(size);
  const right = A4.width - left + HOME_BLEED;
  const bottom = A4.height - top + HOME_BLEED;
  const [gap, length] = [0.5, 4];
  for (let c = 0; c < columns; c++) {
    for (const x of [left + c * step, left + c * step + size]) {
      line(doc, x, top - HOME_BLEED - gap - length, x, top - HOME_BLEED - gap);
      line(doc, x, bottom + gap, x, bottom + gap + length);
    }
  }
  for (let r = 0; r < rows; r++) {
    for (const y of [top + r * step, top + r * step + size]) {
      line(doc, left - HOME_BLEED - gap - length, y, left - HOME_BLEED - gap, y);
      line(doc, right + gap, y, right + gap + length, y);
    }
  }
}

export function line(doc: PDFKit.PDFDocument, x1: number, y1: number, x2: number, y2: number): void {
  doc.moveTo(x1 * PT, y1 * PT).lineTo(x2 * PT, y2 * PT).lineWidth(0.4).stroke('#000');
}

export function note(doc: PDFKit.PDFDocument, value: string, y: number, width = A4.width): void {
  doc.font('bold').fontSize(8).fillColor('#000').text(value, 0, y * PT, { width: width * PT, align: 'center', lineBreak: false });
}
