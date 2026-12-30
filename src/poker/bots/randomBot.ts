// A placeholder that picks a random legal action. It exists only to test the
// engine; the real bots, each with a proper strategy, come in phase 4.
import type { Rng } from '../engine/deck';
import type { Action, LegalActions } from '../engine/hand';

export function randomAction(legal: LegalActions, rng: Rng): Action {
  const pick = <T>(options: T[]): T => options[Math.floor(rng() * options.length)];

  const types: Action['type'][] = [];
  if (legal.fold) types.push('fold');
  if (legal.check) types.push('check');
  if (legal.call > 0) types.push('call');
  if (legal.raise) types.push('raise');

  const type = pick(types);
  if (type !== 'raise') return { type };
  const { min, max } = legal.raise!;
  // The extremes matter most for finding bugs, so pick them often.
  return { type, to: pick([min, max, min + Math.floor(rng() * (max - min + 1))]) };
}
