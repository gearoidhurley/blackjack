// Card counting with the Hi-Lo system.
//
// Low cards leaving the shoe are good for the player (more tens and aces
// left), high cards leaving are bad. So each card seen adds:
//   2-6 = +1      7-9 = 0      10, J, Q, K, A = -1
// The running count is the total so far. The true count divides it by the
// number of decks still in the shoe, so +6 means more with 1 deck left than
// with 6 decks left.
import { cardValue, type Card } from './cards';

export const CARDS_PER_DECK = 52;

export function hiLoValue(card: Card): -1 | 0 | 1 {
  const value = cardValue(card); // ace = 1, tens and faces = 10
  if (value >= 2 && value <= 6) return 1;
  if (value >= 7 && value <= 9) return 0;
  return -1;
}

export function hiLoCount(cards: readonly Card[]): number {
  return cards.reduce((sum, card) => sum + hiLoValue(card), 0);
}

export function decksRemaining(cardsRemaining: number): number {
  return cardsRemaining / CARDS_PER_DECK;
}

/** Running count divided by decks remaining (0 if the shoe is empty). */
export function trueCount(runningCount: number, cardsRemaining: number): number {
  const decks = decksRemaining(cardsRemaining);
  return decks > 0 ? runningCount / decks : 0;
}
