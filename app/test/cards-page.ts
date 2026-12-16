/** Writes dist/test-cards.html: every card's QR code, one at a time, to scan from a computer screen. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import QRCode from 'qrcode';
import { CARD_PREFIX, type SongIndex } from '../src/pack.ts';

const songs = JSON.parse(readFileSync('app/public/songs.json', 'utf8')) as SongIndex;
const codes = [
  ...Object.keys(songs).sort().map((id) => [`Card ${id}`, CARD_PREFIX + id] as const),
  ['Unknown card: should ask to update the app', `${CARD_PREFIX}999`] as const,
  ['Not a game card: nothing should happen', 'https://example.com'] as const,
];
const svgs = await Promise.all(codes.map(([, text]) => QRCode.toString(text, { type: 'svg', errorCorrectionLevel: 'M', margin: 4 })));
const pages = codes.map(([label], i) => `<section${i ? ' hidden' : ''}>${svgs[i]}<p>${label}</p></section>`).join('\n');

mkdirSync('dist', { recursive: true });
writeFileSync(
  'dist/test-cards.html',
  `<!doctype html><html lang="en"><meta charset="utf-8"><title>Test cards</title>
<style>body{margin:0;min-height:100vh;display:grid;place-content:center;justify-items:center;gap:20px;background:#F3EBDD;color:#231F20;font:700 20px system-ui;text-align:center}
svg{width:min(60vh,420px);background:#fff;border-radius:12px}button{font:inherit;padding:14px 32px}small{font-weight:400}</style>
<div>${pages}</div>
<div><button data-step="-1">Back</button> <button data-step="1">Next card</button></div>
<small>The arrow keys work too.</small>
<script>
const pages=[...document.querySelectorAll('section')];let at=0;
const go=(d)=>{pages[at].hidden=true;at=(at+d+pages.length)%pages.length;pages[at].hidden=false};
document.querySelectorAll('button').forEach(b=>b.onclick=()=>go(+b.dataset.step));
addEventListener('keydown',e=>{if(e.key==='ArrowRight')go(1);if(e.key==='ArrowLeft')go(-1)});
</script></html>`,
);
console.log(`Wrote dist/test-cards.html with ${codes.length} codes.`);
