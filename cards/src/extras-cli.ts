import { join } from 'node:path';
import { createCanvas } from '@napi-rs/canvas';
import { writeFileAtomic } from '../../pipeline/src/http.ts';
import { projectRoot } from '../../pipeline/src/paths.ts';
import { readPdf, render } from './check.ts';
import { BOX, boxPdf, TOKEN_GRID, tokensPdf } from './extras.ts';

const DPI = 300;
const px = (mm: number) => Math.round((mm / 25.4) * DPI);

async function main(): Promise<void> {
  const out = (name: string) => join(projectRoot, 'dist', name);
  const box = await boxPdf();
  writeFileAtomic(out('tokens.pdf'), await tokensPdf());
  writeFileAtomic(out('box-face.pdf'), box);

  const page = await render((await readPdf(box))[0]!, DPI);
  const cut = createCanvas(px(BOX.width), px(BOX.height));
  cut.getContext('2d').drawImage(page, -(page.width - cut.width) / 2, -(page.height - cut.height) / 2);
  writeFileAtomic(out('box-face.png'), cut.toBuffer('image/png'));
  console.log(`Made dist/tokens.pdf (${TOKEN_GRID.columns * TOKEN_GRID.rows} tokens per page), dist/box-face.pdf and dist/box-face.png.`);
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
