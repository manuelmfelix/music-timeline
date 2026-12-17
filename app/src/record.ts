/** The record of a song, with its label in the colour of the decade: on the song side of the cards, and on the Reveal screen. */

export const VINYL = '#17151A';
export const GROOVE = '#34303A';
const HOLE = '#F3EBDD';
/** The light on the vinyl, drawn for a record with its centre at (205, 92). */
export const SHINE = 'M130 40 A82 82 0 0 1 182 12';

export const DECADE_COLOURS: Record<number, string> = {
  1950: '#8E1B1B',
  1960: '#8F6A00',
  1970: '#C8581A',
  1980: '#C2255C',
  1990: '#12786B',
  2000: '#1B62B0',
  2010: '#5B3FD6',
  2020: '#3E4A57',
};
const BEFORE_1950 = '#5F3A22';

export function decadeColour(year: number): string {
  const colour = year < 1950 ? BEFORE_1950 : DECADE_COLOURS[Math.floor(year / 10) * 10];
  if (!colour) throw new Error(`There is no card colour for ${year} yet. Add its decade in app/src/record.ts.`);
  return colour;
}

/** The contents of an <svg viewBox="-105 -105 210 210">. */
export function recordSvg(label: string): string {
  const grooves = [56, 64, 72, 80, 88, 96].map((r) => `<circle r="${r}" fill="none" stroke="${GROOVE}"/>`).join('');
  return `<circle r="105" fill="${VINYL}"/>${grooves}
    <path transform="translate(-205 -92)" d="${SHINE}" fill="none" stroke="#fff" stroke-opacity=".16" stroke-width="3" stroke-linecap="round"/>
    <circle r="38" fill="${label}"/><circle r="30" fill="none" stroke="#fff" stroke-opacity=".35"/><circle r="4" fill="${HOLE}"/>`;
}
