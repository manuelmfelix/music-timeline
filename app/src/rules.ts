import { CHALLENGE_COST, FREE_CARD_COST, NAMING_REWARD, SKIP_COST, START_TOKENS, TOKEN_CAP, WIN_CARDS } from './constants.ts';
import { MODES } from './modes.ts';

export interface RulesSection {
  heading: string;
  /** Steps are numbered on screen, the rest gets bullets. */
  ordered?: boolean;
  items: string[];
}

const tokens = (n: number) => `${n} ${n === 1 ? 'token' : 'tokens'}`;

/** The instruction manual. It follows section 2 of SPEC.md, and its numbers come from constants.ts. */
export const RULES: RulesSection[] = [
  {
    heading: 'Goal',
    items: [`Build a timeline of songs, from oldest to newest. The first player with ${WIN_CARDS} cards in their timeline wins.`],
  },
  {
    heading: 'Three ways to play',
    items: Object.values(MODES).map(({ name, text }) => `${name}: ${text.charAt(0).toLowerCase()}${text.slice(1)}`),
  },
  {
    heading: 'Set up',
    ordered: true,
    items: [
      'Shuffle the cards and stack them with the QR codes facing up. No peeking at the other side.',
      `Give each player 1 card and ${tokens(START_TOKENS)}. Keep the other tokens in the middle.`,
      'Everyone turns their card over, so its year can be seen. It is the start of your timeline, and it counts as your first card.',
    ],
  },
  {
    heading: 'Your turn',
    ordered: true,
    items: [
      'Scan the top card. The song starts. Replay it as often as you like.',
      'Put the card in your timeline with the QR code facing up: between two cards, or at either end.',
      'Say your guess out loud. If you know the artist and the title, say them now too.',
      'The other players may challenge you.',
      'Turn the card over. If its year fits there, you keep it. The same year as the card next to it is also right.',
    ],
  },
  {
    heading: 'Challenge',
    items: [
      `Think the card is in the wrong place? Pay ${tokens(CHALLENGE_COST)} and put it where the card should go in that timeline. The card itself does not move.`,
      'The next player decides first, then the one after. Only one player can challenge each card.',
    ],
  },
  {
    heading: 'Who gets the card?',
    items: [
      'You were right: you keep the card. A challenger loses their token.',
      'You were wrong and the challenger was right: the challenger takes the card, puts it in the right place in their own timeline, and gets the token back.',
      'You were both wrong, or you were wrong and nobody challenged: the card is discarded. A challenger loses their token.',
    ],
  },
  {
    heading: 'Tokens',
    items: [
      `Earn ${tokens(NAMING_REWARD)}: on your turn, name the artist and the title before the card is turned over. It counts even if the card is in the wrong place. The table decides what is close enough. You can have ${TOKEN_CAP} at most.`,
      `Skip a song: pay ${tokens(SKIP_COST)} and scan a new card.`,
      `Get a free card: instead of scanning, pay ${tokens(FREE_CARD_COST)}, take the top card, turn it over and put it in the right place.`,
    ],
  },
  {
    heading: 'In the digital game',
    items: [
      'The rules are the same. The app deals the songs, and you tap the place in your timeline.',
      'A challenger taps another place. The app then shows the answer and moves the cards and the tokens.',
      'Pass the phone on after each turn.',
    ],
  },
  {
    heading: 'End of the game',
    items: [
      `You win as soon as you have ${WIN_CARDS} cards, even if the last one was taken in a challenge or paid for with tokens.`,
      'If the stack runs out, shuffle the discarded cards and go on.',
    ],
  },
];
