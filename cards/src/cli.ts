import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { writeFileAtomic } from '../../pipeline/src/http.ts';
import { blockedSongs, loadLock } from '../../pipeline/src/lock.ts';
import { pathsFor, projectRoot } from '../../pipeline/src/paths.ts';
import { checkPrintShopPdf } from './check.ts';
import type { Card } from './design.ts';
import { previewPng } from './preview.ts';
import { homePdf, printShopPdf } from './sheets.ts';

const USAGE = `Usage: npm run cards -- [card IDs] [--size 60]

  Writes dist/cards-home.pdf, dist/cards-print-shop.pdf and dist/cards-preview.png.
  Card IDs limit it to those cards, for example to reprint a damaged one.
  --size is the side of a card in millimetres.`;

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { size: { type: 'string', default: '60' }, help: { type: 'boolean' } } });
  if (values.help) return console.log(USAGE);
  const size = Number(values.size);
  // Below this the QR code would be smaller than the 28 mm in the spec.
  if (!(size >= 57 && size <= 100)) throw new Error('--size must be between 57 and 100 mm.');

  const lock = loadLock(pathsFor(projectRoot).lock);
  const blocked = blockedSongs(lock).map(([id]) => id);
  if (blocked.length) throw new Error(`No cards were made. Blocked songs: ${blocked.join(', ')}. Run "npm run pipeline -- report".`);
  const unknown = positionals.filter((id) => !lock.songs[id]);
  if (unknown.length) throw new Error(`Unknown cards: ${unknown.join(', ')}`);
  const cards = Object.entries(lock.songs)
    // JavaScript lists keys like "100" before "001".
    .sort(([a], [b]) => a.localeCompare(b))
    .filter(([id]) => positionals.length === 0 || positionals.includes(id))
    .map(([id, { year, artist, title }]): Card => {
      if (year === null) throw new Error(`Song ${id} has no year`);
      return { id, year, artist, title };
    });
  if (cards.length === 0) throw new Error('There are no songs yet.');

  const shop = await printShopPdf(cards, size);
  await checkPrintShopPdf(shop, cards);
  const out = (name: string) => join(projectRoot, 'dist', name);
  writeFileAtomic(out('cards-print-shop.pdf'), shop);
  writeFileAtomic(out('cards-home.pdf'), await homePdf(cards, size));
  writeFileAtomic(out('cards-preview.png'), await previewPng(cards, size));
  console.log(`Made ${cards.length} cards of ${size} mm. Every QR code and text was read back from the PDF and is right.`);

  const unsure = cards.filter((c) => lock.songs[c.id]!.flags.length > 0).map((c) => c.id);
  if (unsure.length) console.log(`Warning: the year is not confirmed for ${unsure.join(', ')}. Check "npm run pipeline -- report" before printing.`);
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
