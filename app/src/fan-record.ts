/** The special pink record for BLACKPINK and JENNIE: on the song side of their cards, and on the Reveal screen. */

export const FAN = { vinyl: '#17151A', pink: '#F4A6C6', hotPink: '#E8488F', palePink: '#FBD9E6', ruby: '#B3123F', rubyLight: '#E2466F', hole: '#F3EBDD' };

/** Shapes about 100 units wide, around (0, 0). */
export const HEART = 'M0 44C-18 28-50 8-50-18C-50-34-38-45-24-45C-13-45-4-39 0-29C4-39 13-45 24-45C38-45 50-34 50-18C50 8 18 28 0 44Z';
export const SPARKLE = 'M0-50Q7.5-7.5 50 0Q7.5 7.5 0 50Q-7.5 7.5-50 0Q-7.5-7.5 0-50Z';
/** A cut gem, for JENNIE's album "Ruby". */
export const RUBY = {
  outline: 'M-28-40H28L50-12L0 46L-50-12Z',
  facets: 'M-28-40L-18-12L0-40L18-12L28-40ZM-18-12H18L0 46Z',
  edges: 'M-50-12H50M-28-40L-18-12L0 46L18-12L28-40M-18-12L0-40L18-12',
};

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

/** The contents of an <svg viewBox="-105 -105 210 210">. */
export function fanRecordSvg({ words, centre }: FanRecord): string {
  const ring = (r: number, colour: string, width: number) => `<circle r="${r}" fill="none" stroke="${colour}" stroke-width="${width}"/>`;
  const around = [0, 120, 240].map(
    (angle) => `<g transform="rotate(${angle})">
      <text text-anchor="middle" fill="${FAN.pink}" font-family="DM Sans" font-weight="700" font-size="15" letter-spacing="1.8"><textPath href="#fan-arc" startOffset="50%">${words}</textPath></text>
      <g transform="rotate(60)"><path transform="translate(0 -80) scale(.15)" fill="${FAN.hotPink}" d="${HEART}"/></g>
      ${[49, 71].map((a) => `<path transform="rotate(${a}) translate(0 -80) scale(.09)" fill="${FAN.palePink}" d="${SPARKLE}"/>`).join('')}
    </g>`,
  );
  const middle =
    centre === 'heart'
      ? `<path transform="translate(0 1) scale(.46)" fill="${FAN.vinyl}" d="${HEART}"/>`
      : `<g transform="translate(0 1) scale(.46)" stroke-linejoin="round"><path fill="${FAN.ruby}" d="${RUBY.outline}"/><path fill="${FAN.rubyLight}" d="${RUBY.facets}"/>
         <path fill="none" stroke="${FAN.palePink}" stroke-width="2" d="${RUBY.edges}"/><path fill="none" stroke="${FAN.vinyl}" stroke-width="4" d="${RUBY.outline}"/></g>`;
  return `<defs><path id="fan-arc" d="M-75 0A75 75 0 0 1 75 0"/></defs>
    <circle r="105" fill="${FAN.vinyl}"/>${ring(101, FAN.hotPink, 2.5)}${ring(95, FAN.pink, 0.8)}${[66, 60, 54].map((r) => ring(r, FAN.hotPink, 0.8)).join('')}${ring(47, FAN.pink, 1.6)}
    ${around.join('')}<circle r="40" fill="${FAN.pink}"/>${ring(35.5, FAN.vinyl, 1)}${middle}<circle r="4" fill="${FAN.hole}"/>`;
}
