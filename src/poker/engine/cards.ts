// Cards. Each card is a whole number from 0 to 51, because the evaluator looks
// at millions of hands and plain numbers are fast: rank * 4 + suit.

export type Card = number;

export const RANKS = '23456789TJQKA';
export const SUITS = 'cdhs';

/** 0 for a two, up to 12 for an ace. */
export const rankOf = (card: Card): number => card >> 2;
export const suitOf = (card: Card): number => card & 3;

/** Reads a card such as "Ah" or "Tc". */
export function parseCard(text: string): Card {
  const rank = RANKS.indexOf(text[0]);
  const suit = SUITS.indexOf(text[1]);
  if (text.length !== 2 || rank < 0 || suit < 0) throw new Error(`Not a card: "${text}"`);
  return rank * 4 + suit;
}

/** Reads cards separated by spaces: "Ah Kd 2c". */
export const parseCards = (text: string): Card[] => text.trim().split(/\s+/).map(parseCard);

export const formatCard = (card: Card): string => RANKS[rankOf(card)] + SUITS[suitOf(card)];
