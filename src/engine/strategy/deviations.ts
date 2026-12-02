// Count plays: the "Illustrious 18", the most valuable changes to basic
// strategy when you're counting (Hi-Lo, from Don Schlesinger's Blackjack
// Attack). Each one has an index: at that true count or higher you make one
// play, below it the other.
//
// Unlike basic strategy, these are the standard published numbers, not
// something we calculate.
import type { CardValue, Play, StrategyRules } from './basicStrategy';

export type InsurancePlay = 'insurance' | 'no-insurance';

export interface Deviation {
  /** Short name, e.g. "16 vs 10". */
  name: string;
  /** Which hands it applies to. */
  hand: { kind: 'hard'; total: number } | { kind: 'pair'; value: CardValue } | { kind: 'insurance' };
  up: CardValue;
  /** True count at which the play switches. */
  index: number;
  /** The play at the index or higher, and below it. */
  atOrAbove: Play | InsurancePlay;
  below: Play | InsurancePlay;
  /** Some indices only hold for some rules. */
  onlyIf?: (rules: StrategyRules) => boolean;
}

const hard = (total: number) => ({ kind: 'hard' as const, total });
const pair = (value: CardValue) => ({ kind: 'pair' as const, value });

export const ILLUSTRIOUS_18: readonly Deviation[] = [
  { name: 'Insurance', hand: { kind: 'insurance' }, up: 1, index: 3, atOrAbove: 'insurance', below: 'no-insurance' },
  { name: '16 vs 10', hand: hard(16), up: 10, index: 0, atOrAbove: 'stand', below: 'hit' },
  { name: '15 vs 10', hand: hard(15), up: 10, index: 4, atOrAbove: 'stand', below: 'hit' },
  { name: '10,10 vs 5', hand: pair(10), up: 5, index: 5, atOrAbove: 'split', below: 'stand' },
  { name: '10,10 vs 6', hand: pair(10), up: 6, index: 4, atOrAbove: 'split', below: 'stand' },
  { name: '10 vs 10', hand: hard(10), up: 10, index: 4, atOrAbove: 'double', below: 'hit' },
  { name: '12 vs 3', hand: hard(12), up: 3, index: 2, atOrAbove: 'stand', below: 'hit' },
  { name: '12 vs 2', hand: hard(12), up: 2, index: 3, atOrAbove: 'stand', below: 'hit' },
  // With H17 the basic play is already to double, so this index is for S17 tables.
  {
    name: '11 vs A',
    hand: hard(11),
    up: 1,
    index: 1,
    atOrAbove: 'double',
    below: 'hit',
    onlyIf: (rules) => !rules.dealerHitsSoft17,
  },
  { name: '9 vs 2', hand: hard(9), up: 2, index: 1, atOrAbove: 'double', below: 'hit' },
  { name: '10 vs A', hand: hard(10), up: 1, index: 4, atOrAbove: 'double', below: 'hit' },
  { name: '9 vs 7', hand: hard(9), up: 7, index: 3, atOrAbove: 'double', below: 'hit' },
  { name: '16 vs 9', hand: hard(16), up: 9, index: 5, atOrAbove: 'stand', below: 'hit' },
  { name: '13 vs 2', hand: hard(13), up: 2, index: -1, atOrAbove: 'stand', below: 'hit' },
  { name: '12 vs 4', hand: hard(12), up: 4, index: 0, atOrAbove: 'stand', below: 'hit' },
  { name: '12 vs 5', hand: hard(12), up: 5, index: -2, atOrAbove: 'stand', below: 'hit' },
  { name: '12 vs 6', hand: hard(12), up: 6, index: -1, atOrAbove: 'stand', below: 'hit' },
  { name: '13 vs 3', hand: hard(13), up: 3, index: -2, atOrAbove: 'stand', below: 'hit' },
];

/** True counts are rounded down for index plays and betting (+2.9 plays as +2). */
export const wholeTrueCount = (trueCount: number): number => Math.floor(trueCount + 1e-9);

export interface DeviationCheck {
  deviation: Deviation;
  /** The right play at this count. */
  play: Play | InsurancePlay;
}

/**
 * The count play for this situation, if one of the 18 covers it.
 * `basic` is the basic-strategy play; a deviation only applies when basic
 * strategy is one of its two plays (so 8,8 vs 10, which you split, isn't
 * treated as "16 vs 10").
 */
export function findDeviation(
  rules: StrategyRules,
  situation:
    | { kind: 'insurance' }
    | { kind: 'hand'; total: number; soft: boolean; pairValue: CardValue | null; up: CardValue; canDouble: boolean; canSplit: boolean },
  basic: Play | InsurancePlay,
  trueCount: number,
): DeviationCheck | null {
  const tc = wholeTrueCount(trueCount);
  for (const deviation of ILLUSTRIOUS_18) {
    if (deviation.onlyIf && !deviation.onlyIf(rules)) continue;
    const { hand } = deviation;
    if (situation.kind === 'insurance') {
      if (hand.kind !== 'insurance') continue;
    } else {
      if (hand.kind === 'insurance' || situation.up !== deviation.up) continue;
      if (hand.kind === 'hard' && (situation.soft || situation.total !== hand.total)) continue;
      if (hand.kind === 'pair' && (situation.pairValue !== hand.value || !situation.canSplit)) continue;
      const needsDouble = deviation.atOrAbove === 'double' || deviation.below === 'double';
      if (needsDouble && !situation.canDouble) continue;
    }
    if (basic !== deviation.atOrAbove && basic !== deviation.below) continue;
    return { deviation, play: tc >= deviation.index ? deviation.atOrAbove : deviation.below };
  }
  return null;
}
