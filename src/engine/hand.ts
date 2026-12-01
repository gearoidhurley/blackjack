// Working out what a hand is worth, including the soft/hard ace logic.
import { cardValue, type Card } from './cards';

export interface HandValue {
  /** Best total: an ace counts as 11 if that doesn't bust the hand. */
  total: number;
  /** True when an ace is currently being counted as 11 (e.g. A+6 is "soft 17"). */
  soft: boolean;
}

/**
 * Count every ace as 1 first. Then, if there is at least one ace and adding 10
 * keeps us at 21 or under, count ONE ace as 11. (Two aces as 11 would be 22,
 * so at most one ace can ever be "high".)
 */
export function handValue(cards: readonly Card[]): HandValue {
  let total = 0;
  let hasAce = false;
  for (const card of cards) {
    total += cardValue(card);
    if (card.rank === 'A') hasAce = true;
  }
  if (hasAce && total + 10 <= 21) return { total: total + 10, soft: true };
  return { total, soft: false };
}

/** A natural: exactly two cards totalling 21. (Split hands are excluded in game.ts.) */
export function isBlackjack(cards: readonly Card[]): boolean {
  return cards.length === 2 && handValue(cards).total === 21;
}

export function isBust(cards: readonly Card[]): boolean {
  return handValue(cards).total > 21;
}
