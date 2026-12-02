// Cards: the most basic building block. No game rules here, just what a card is.

export const SUITS = ['spades', 'hearts', 'diamonds', 'clubs'] as const;
export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'] as const;

export type Suit = (typeof SUITS)[number];
export type Rank = (typeof RANKS)[number];

export interface Card {
  rank: Rank;
  suit: Suit;
}

/** Blackjack value of a single card. Aces count as 1 here; hand.ts decides when an ace is worth 11. */
export function cardValue(card: Card): number {
  if (card.rank === 'A') return 1;
  if (card.rank === 'J' || card.rank === 'Q' || card.rank === 'K') return 10;
  return Number(card.rank);
}

/** One standard 52-card deck, in order. */
export function createDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) deck.push({ rank, suit });
  }
  return deck;
}

/**
 * A card's own permanent ID, unique across the whole session.
 *
 * Every card that comes out of the shoe is its own object (the shoe builds
 * fresh cards at each shuffle), so we give each object a number the first
 * time it's asked for and remember it. The screen uses this to tell cards
 * apart: a card keeps its ID wherever it moves (e.g. to a new hand on a
 * split), so a card already on the table is never mistaken for a new one.
 */
const cardIds = new WeakMap<Card, number>();
let nextCardId = 1;
export function cardKey(card: Card): number {
  let id = cardIds.get(card);
  if (id === undefined) {
    id = nextCardId++;
    cardIds.set(card, id);
  }
  return id;
}
