// The deck. The seeded generator and shuffle are shared with the blackjack
// engine: the same seed always gives the same order, so any hand can be replayed.
import { seededRng, shuffleInPlace, type Rng } from '../../engine/random';
import type { Card } from './cards';

export { seededRng, type Rng };

export function shuffledDeck(seed: number): Card[] {
  return shuffleInPlace(
    Array.from({ length: 52 }, (_, card) => card),
    seededRng(seed),
  );
}
