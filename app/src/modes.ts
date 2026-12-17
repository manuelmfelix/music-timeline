/** The three ways to play, in the order of the menu. Their colours are in style.css. */
export const MODES = {
  main: { name: 'Main game mode', text: 'Real cards and tokens. The phone only plays the songs.' },
  own: { name: 'Tracking game mode', text: "Real cards, and everyone uses their own phone. It keeps the owner's timeline and tokens." },
  digital: { name: 'Digital game mode', text: 'No cards or tokens. Everyone plays on this phone, and the app keeps the score.' },
} as const;

export type Mode = keyof typeof MODES;
