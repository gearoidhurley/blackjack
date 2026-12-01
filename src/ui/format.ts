// Small helpers that turn engine data into text for the screen.
import { handValue, isBlackjack, type Card, type Outcome, type Suit } from '../engine';

export const SUIT_SYMBOL: Record<Suit, string> = {
  spades: '♠',
  hearts: '♥',
  diamonds: '♦',
  clubs: '♣',
};

export function isRed(card: Card): boolean {
  return card.suit === 'hearts' || card.suit === 'diamonds';
}

/**
 * "7/17" for a soft hand still being played, "Blackjack", "Bust" or just the
 * number. Once a hand is finished there's no choice left, so show one number.
 */
export function describeTotal(cards: Card[], options: { canBeBlackjack?: boolean; finished?: boolean } = {}): string {
  const { canBeBlackjack = true, finished = false } = options;
  if (cards.length === 0) return '';
  if (canBeBlackjack && isBlackjack(cards)) return 'Blackjack';
  const { total, soft } = handValue(cards);
  if (total > 21) return `Bust (${total})`;
  if (soft && total < 21 && !finished) return `${total - 10}/${total}`;
  return String(total);
}

/** Chips can be halves (a 3:2 payout on 15 is 22.5), so allow one decimal. */
export function formatChips(amount: number): string {
  return amount.toLocaleString('en-US', { maximumFractionDigits: 1 });
}

export const OUTCOME_LABEL: Record<Outcome, string> = {
  blackjack: 'Blackjack!',
  win: 'Win',
  push: 'Push',
  lose: 'Lose',
  bust: 'Bust',
};
