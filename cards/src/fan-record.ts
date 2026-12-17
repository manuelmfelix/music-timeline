/** The special pink record on the song side of BLACKPINK and JENNIE cards. */

const VINYL = '#17151A';
const PINK = '#F4A6C6';
const HOT_PINK = '#E8488F';
const PALE_PINK = '#FBD9E6';
const RUBY = '#B3123F';
const RUBY_LIGHT = '#E2466F';

export interface FanRecord {
  words: string;
  centre: 'heart' | 'ruby';
}

/** Cards that JENNIE shares with other artists count too. */
export function fanRecord(artist: string): FanRecord | undefined {
  if (/\bBLACKPINK\b/i.test(artist)) return { words: 'BLACKPINK', centre: 'heart' };
  if (/\bJENNIE\b/i.test(artist)) return { words: 'JENNIE', centre: 'ruby' };
  return undefined;
}

export function drawFanRecord(doc: PDFKit.PDFDocument, x: number, y: number, { words, centre }: FanRecord): void {
  doc.save().translate(x, y);
  doc.circle(0, 0, 105).fill(VINYL);
  doc.circle(0, 0, 101).lineWidth(2.5).stroke(HOT_PINK);
  doc.circle(0, 0, 95).lineWidth(0.8).stroke(PINK);
  for (const r of [66, 60, 54]) doc.circle(0, 0, r).lineWidth(0.8).stroke(HOT_PINK);
  doc.circle(0, 0, 47).lineWidth(1.6).stroke(PINK);

  // Words and hearts take turns around the record.
  const repeats = 3;
  for (let i = 0; i < repeats; i++) {
    const middle = 180 + (i * 360) / repeats;
    wordsOnCircle(doc, words, middle, 75, 15);
    heartAt(doc, middle + 180 / repeats, 80, 15, HOT_PINK);
    for (const side of [-11, 11]) sparkleAt(doc, middle + 180 / repeats + side, 80, 4.5);
  }

  doc.circle(0, 0, 40).fill(PINK);
  doc.circle(0, 0, 35.5).lineWidth(1).stroke(VINYL);
  if (centre === 'heart') {
    heart(doc, 0, 1, 46, VINYL);
  } else {
    ruby(doc, 46);
  }
  doc.circle(0, 0, 4).fill('#F3EBDD');
  doc.restore();
}

/** Runs `draw` at an angle (degrees, clockwise from the top) and distance from the centre, upright on the circle. */
function onCircle(doc: PDFKit.PDFDocument, angle: number, radius: number, draw: () => void): void {
  doc.save().rotate(angle).translate(0, -radius);
  draw();
  doc.restore();
}

/**
 * Drawn as shapes, not as PDF text, because the check in check.ts reads all text on the card
 * and it must be the song only.
 */
function wordsOnCircle(doc: PDFKit.PDFDocument, words: string, middle: number, radius: number, size: number): void {
  const { font } = (doc.font('bold') as unknown as { _font: { font: OutlineFont } })._font;
  const scale = size / font.unitsPerEm;
  const spacing = 0.12 * size;
  const glyphs = font.layout(words).glyphs.map((g) => ({ outline: g.path.toSVG(), width: g.advanceWidth * scale }));
  const total = glyphs.reduce((sum, g) => sum + g.width + spacing, -spacing);
  const degrees = (length: number) => ((length / radius) * 180) / Math.PI;
  let at = -total / 2;
  for (const { outline, width } of glyphs) {
    onCircle(doc, middle + degrees(at + width / 2), radius, () => {
      doc.translate(-width / 2, 0).scale(scale, -scale).path(outline).fill(PINK);
    });
    at += width + spacing;
  }
}

interface OutlineFont {
  unitsPerEm: number;
  layout(text: string): { glyphs: { advanceWidth: number; path: { toSVG(): string } }[] };
}

function heartAt(doc: PDFKit.PDFDocument, angle: number, radius: number, size: number, colour: string): void {
  onCircle(doc, angle, radius, () => heart(doc, 0, 0, size, colour));
}

/** A heart `size` wide, centred on (x, y). */
function heart(doc: PDFKit.PDFDocument, x: number, y: number, size: number, colour: string): void {
  doc.save().translate(x, y).scale(size / 100);
  doc.path('M0 44C-18 28-50 8-50-18C-50-34-38-45-24-45C-13-45-4-39 0-29C4-39 13-45 24-45C38-45 50-34 50-18C50 8 18 28 0 44Z').fill(colour);
  doc.restore();
}

function sparkleAt(doc: PDFKit.PDFDocument, angle: number, radius: number, size: number): void {
  onCircle(doc, angle, radius, () => {
    doc.scale(size / 10).path('M0-10Q1.5-1.5 10 0Q1.5 1.5 0 10Q-1.5 1.5-10 0Q-1.5-1.5 0-10Z').fill(PALE_PINK);
  });
}

/** A cut gem, for JENNIE's album "Ruby". */
function ruby(doc: PDFKit.PDFDocument, size: number): void {
  doc.save().translate(0, 1).scale(size / 100);
  doc.path('M-28-40H28L50-12L0 46L-50-12Z').fill(RUBY);
  doc.path('M-28-40L-18-12L0-40L18-12L28-40Z').fill(RUBY_LIGHT);
  doc.path('M-18-12H18L0 46Z').fill(RUBY_LIGHT);
  doc.path('M-50-12H50M-28-40L-18-12L0 46L18-12L28-40M-18-12L0-40L18-12').lineWidth(2).lineJoin('round').stroke(PALE_PINK);
  doc.path('M-28-40H28L50-12L0 46L-50-12Z').lineWidth(4).lineJoin('round').stroke(VINYL);
  doc.restore();
}
