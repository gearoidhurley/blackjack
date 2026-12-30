// How good a bot thinks its cards are.
import { RANKS, rankOf, suitOf, type Card } from '../engine/cards';
import type { Rng } from '../engine/deck';
import { handClassCombos } from '../engine/equity';
import { evaluate } from '../engine/evaluator';
import order from './handOrder.json';

/** All 1,326 two-card hands, best first. */
export const HANDS: readonly Card[][] = order.flatMap(handClassCombos);

/** Where each kind of hand sits: 0.02 means the top 2% of hands. */
const TOP = new Map<string, number>();
let counted = 0;
for (const name of order) {
  counted += handClassCombos(name).length;
  TOP.set(name, counted / HANDS.length);
}

/** The name of a hand in the charts, such as "AKs". */
export function handClass([a, b]: Card[]): string {
  const [high, low] = rankOf(a) >= rankOf(b) ? [a, b] : [b, a];
  const ranks = RANKS[rankOf(high)] + RANKS[rankOf(low)];
  return rankOf(high) === rankOf(low) ? ranks : ranks + (suitOf(high) === suitOf(low) ? 's' : 'o');
}

export const topShare = (hole: Card[]): number => TOP.get(handClass(hole))!;

/**
 * Estimated share of the pot against opponents who each hold a random hand from
 * the top of the order: 0.3 means one of the best 30% of hands. It deals random
 * hands and boards from the cards this player can't see, so it never needs to
 * know what anyone holds.
 */
export function estimateEquity(hole: Card[], board: Card[], opponents: number[], samples: number, rng: Rng): number {
  let share = 0;
  const used = new Uint8Array(52);
  const mine = [...hole, ...board, ...Array<Card>(5 - board.length).fill(0)];
  const theirs = [0, 0, ...mine.slice(2)];
  for (let i = 0; i < samples; i++) {
    used.fill(0);
    for (const card of hole) used[card] = 1;
    for (const card of board) used[card] = 1;
    const hands = opponents.map((top) => {
      for (;;) {
        const hand = HANDS[Math.floor(rng() * Math.max(12, top * HANDS.length))];
        if (used[hand[0]] || used[hand[1]]) continue;
        used[hand[0]] = used[hand[1]] = 1;
        return hand;
      }
    });
    for (let place = 2 + board.length; place < 7; place++) {
      let card: Card;
      do card = Math.floor(rng() * 52);
      while (used[card]);
      used[card] = 1;
      mine[place] = theirs[place] = card;
    }
    const score = evaluate(mine);
    let ties = 1;
    for (const hand of hands) {
      [theirs[0], theirs[1]] = hand;
      const other = evaluate(theirs);
      if (other > score) {
        ties = 0;
        break;
      }
      if (other === score) ties++;
    }
    if (ties) share += 1 / ties;
  }
  return share / samples;
}
