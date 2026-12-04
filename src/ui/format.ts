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
  surrender: 'Surrender',
};

/** The rules printed on the felt, e.g. "Blackjack pays 3 to 2 · Dealer stands on soft 17 · Insurance pays 2 to 1". */
export function feltText(rules: {
  blackjackPayout: number;
  dealerHitsSoft17: boolean;
  holeCard?: 'peek' | 'none';
  surrender?: 'none' | 'late';
}): string {
  const pays = rules.blackjackPayout === 1.2 ? '6 to 5' : rules.blackjackPayout === 1.5 ? '3 to 2' : `${rules.blackjackPayout} to 1`;
  const parts = [`Blackjack pays ${pays}`, `Dealer ${rules.dealerHitsSoft17 ? 'hits' : 'stands on'} soft 17`];
  if (rules.holeCard === 'none') parts.push('No hole card');
  if (rules.surrender === 'late') parts.push('Late surrender');
  parts.push('Insurance pays 2 to 1');
  return parts.join(' · ');
}
