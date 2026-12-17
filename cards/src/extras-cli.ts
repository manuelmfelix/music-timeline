import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { createCanvas } from '@napi-rs/canvas';
import { writeFileAtomic } from '../../pipeline/src/http.ts';
import { projectRoot } from '../../pipeline/src/paths.ts';
import { readPdf, render } from './check.ts';
import { BOX, boxPdf, insertsPdf, TOKEN_GRID, tokensPdf } from './extras.ts';

const USAGE = `Usage: npm run extras -- [--for NAME] [--title TEXT] [--pack-link URL]

  Writes the tokens, the box face and the cards for inside the box to dist/.
  --for adds a dedication to that person.
  --title is its large text, "For NAME" unless given.
  --pack-link adds a code to the Start here card, to download audio-pack.zip.
  None of this is saved anywhere but in dist/, so it stays out of the public repository.`;

const DPI = 300;
const px = (mm: number) => Math.round((mm / 25.4) * DPI);

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { for: { type: 'string' }, title: { type: 'string' }, 'pack-link': { type: 'string' }, help: { type: 'boolean' } } });
  if (values.help) return console.log(USAGE);
  const packLink = values['pack-link'];
  if (packLink !== undefined && !/^https:\/\/\S+$/.test(packLink)) throw new Error('--pack-link must start with https://');
  const out = (name: string) => join(projectRoot, 'dist', name);
  const box = await boxPdf();
  writeFileAtomic(out('tokens.pdf'), await tokensPdf());
  writeFileAtomic(out('box-face.pdf'), box);
  writeFileAtomic(out('box-inserts.pdf'), await insertsPdf({ name: values.for, title: values.title, packLink }));

  const page = await render((await readPdf(box))[0]!, DPI);
  const cut = createCanvas(px(BOX.width), px(BOX.height));
  cut.getContext('2d').drawImage(page, -(page.width - cut.width) / 2, -(page.height - cut.height) / 2);
  writeFileAtomic(out('box-face.png'), cut.toBuffer('image/png'));
  console.log(`Made dist/tokens.pdf (${TOKEN_GRID.columns * TOKEN_GRID.rows} tokens per page), dist/box-face.pdf, dist/box-face.png and dist/box-inserts.pdf.`);
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
