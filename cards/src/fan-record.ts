/** Draws the special pink record in a PDF. It looks the same as fanRecordSvg in the app. */
import { FAN, HEART, RUBY, SPARKLE, type FanRecord } from '../../app/src/fan-record.ts';

export function drawFanRecord(doc: PDFKit.PDFDocument, x: number, y: number, { words, centre }: FanRecord): void {
  doc.save().translate(x, y);
  doc.circle(0, 0, 105).fill(FAN.vinyl);
  doc.circle(0, 0, 101).lineWidth(2.5).stroke(FAN.hotPink);
  doc.circle(0, 0, 95).lineWidth(0.8).stroke(FAN.pink);
  for (const r of [66, 60, 54]) doc.circle(0, 0, r).lineWidth(0.8).stroke(FAN.hotPink);
  doc.circle(0, 0, 47).lineWidth(1.6).stroke(FAN.pink);

  // Words and hearts take turns around the record.
  const repeats = 3;
  for (let i = 0; i < repeats; i++) {
    const middle = 180 + (i * 360) / repeats;
    wordsOnCircle(doc, words, middle, 75, 15);
    heartAt(doc, middle + 180 / repeats, 80, 15, FAN.hotPink);
    for (const side of [-11, 11]) sparkleAt(doc, middle + 180 / repeats + side, 80, 9);
  }

  doc.circle(0, 0, 40).fill(FAN.pink);
  doc.circle(0, 0, 35.5).lineWidth(1).stroke(FAN.vinyl);
  if (centre === 'heart') {
    heart(doc, 0, 1, 46, FAN.vinyl);
  } else {
    ruby(doc, 46);
  }
  doc.circle(0, 0, 4).fill(FAN.hole);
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
      doc.translate(-width / 2, 0).scale(scale, -scale).path(outline).fill(FAN.pink);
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
  doc.save().translate(x, y).scale(size / 100).path(HEART).fill(colour).restore();
}

function sparkleAt(doc: PDFKit.PDFDocument, angle: number, radius: number, size: number): void {
  onCircle(doc, angle, radius, () => doc.scale(size / 100).path(SPARKLE).fill(FAN.palePink));
}

function ruby(doc: PDFKit.PDFDocument, size: number): void {
  doc.save().translate(0, 1).scale(size / 100).lineJoin('round');
  doc.path(RUBY.outline).fill(FAN.ruby);
  doc.path(RUBY.facets).fill(FAN.rubyLight);
  doc.path(RUBY.edges).lineWidth(2).stroke(FAN.palePink);
  doc.path(RUBY.outline).lineWidth(4).stroke(FAN.vinyl);
  doc.restore();
}
