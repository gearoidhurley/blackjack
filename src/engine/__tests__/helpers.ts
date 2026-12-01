import type { Card, Rank } from '../cards';
import { BlackjackGame } from '../game';
import type { Rules } from '../rules';
import { Shoe } from '../shoe';

/** Make cards from ranks; suits don't matter in blackjack so we cycle through them. */
export function cards(...ranks: Rank[]): Card[] {
  const suits = ['spades', 'hearts', 'diamonds', 'clubs'] as const;
  return ranks.map((rank, i) => ({ rank, suit: suits[i % 4] }));
}

/**
 * Build a game whose shoe deals exactly these cards first.
 * Deal order is: player, dealer up-card, player, dealer hole card, then `extra` in order.
 */
export function rigged(
  player: [Rank, Rank],
  dealer: [Rank, Rank],
  extra: Rank[] = [],
  options: { rules?: Partial<Rules>; bankroll?: number } = {},
): BlackjackGame {
  const order: Rank[] = [player[0], dealer[0], player[1], dealer[1], ...extra];
  return new BlackjackGame({ ...options, shoe: Shoe.stacked(cards(...order)) });
}
