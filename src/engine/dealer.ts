// The dealer has no choices: these fixed rules decide every move.
import type { Card } from './cards';
import { handValue } from './hand';
import type { Rules } from './rules';

export function dealerShouldHit(cards: readonly Card[], rules: Pick<Rules, 'dealerHitsSoft17'>): boolean {
  const { total, soft } = handValue(cards);
  if (total < 17) return true;
  if (total === 17 && soft && rules.dealerHitsSoft17) return true;
  return false;
}
