// Works out the order of starting hands that the bots use. Only the script
// scripts/build-poker-hand-order.mjs runs this; the app loads its result.
import { frequency, HAND_CLASSES, chartById } from '../content/ranges';
import { seededRng } from '../engine/deck';
import { handClassCombos } from '../engine/equity';
import { evaluate } from '../engine/evaluator';

/** Best first: by estimated equity against a typical button opening range, all-in before the flop. */
export function rankHands(samples: number, seed: number): string[] {
  const rng = seededRng(seed);
  const button = chartById('BTN-open');
  const range = HAND_CLASSES.filter((hand) => frequency(button, hand, 'raise') >= 0.5).flatMap(handClassCombos);
  const equity = new Map<string, number>();
  for (const hand of HAND_CLASSES) {
    const hole = handClassCombos(hand)[0];
    let won = 0;
    for (let i = 0; i < samples;) {
      const other = range[Math.floor(rng() * range.length)];
      if (other.some((card) => hole.includes(card))) continue;
      const used = [...hole, ...other];
      while (used.length < 9) {
        const card = Math.floor(rng() * 52);
        if (!used.includes(card)) used.push(card);
      }
      const board = used.slice(4);
      const [mine, theirs] = [evaluate([...hole, ...board]), evaluate([...other, ...board])];
      won += mine > theirs ? 1 : mine === theirs ? 0.5 : 0;
      i++;
    }
    equity.set(hand, won / samples);
  }
  return [...HAND_CLASSES].sort((a, b) => equity.get(b)! - equity.get(a)!);
}
