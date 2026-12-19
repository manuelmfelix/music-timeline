import { expect, it } from 'vitest';
import { homeBackSvg } from '../src/home-record.ts';

it('has no second side without a name', () => {
  expect(homeBackSvg(undefined)).toBeUndefined();
  expect(homeBackSvg('  ')).toBeUndefined();
});

it('writes the name three times around the pink record, with a heart', () => {
  const svg = homeBackSvg(' Ana ')!;
  expect(svg.match(/>ANA</g)).toHaveLength(3);
  expect(svg).toContain('#F4A6C6');
});

it('keeps markup out of the name', () => {
  expect(homeBackSvg('<b>Zé</b>')).toContain('>BZÉB<');
});
