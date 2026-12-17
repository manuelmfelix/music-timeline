import { expect, it } from 'vitest';
import { FREE_CARD_COST, START_TOKENS, TOKEN_CAP, WIN_CARDS } from '../src/constants.ts';
import { RULES } from '../src/rules.ts';

const text = RULES.map((s) => [s.heading, ...s.items].join('\n')).join('\n');

it('uses the numbers from the constants', () => {
  expect(text).toContain(`first player with ${WIN_CARDS} cards`);
  expect(text).toContain(`1 card and ${START_TOKENS} tokens`);
  expect(text).toContain(`${TOKEN_CAP} at most`);
  expect(text).toContain(`pay ${FREE_CARD_COST} tokens`);
  expect(text).toContain('Pay 1 token and');
});

it('does not give away the hidden Reveal control', () => {
  expect(text).not.toMatch(/reveal/i);
});
