// Bet sizing from the count: a simple betting ramp.
//
//   true count +1 or below  -> 1 unit
//   above that              -> (true count - 1) units, up to your maximum spread
//
// One unit is the table minimum unless you choose another size.
import { wholeTrueCount } from './deviations';

/** How many units to bet at this true count. */
export function recommendedUnits(trueCount: number, maxUnits: number): number {
  const tc = wholeTrueCount(trueCount);
  return Math.max(1, Math.min(maxUnits, tc - 1));
}

export interface RampSettings {
  /** One unit, in chips. */
  unit: number;
  /** Largest bet, in units (e.g. 8 for a 1-8 spread). */
  maxUnits: number;
}

export type BetVerdict = 'under' | 'right' | 'over';

/** More than 25% away from the recommendation counts as under- or over-betting. */
export const BET_TOLERANCE = 0.25;

export interface BetCheck {
  trueCount: number;
  units: number;
  recommended: number;
  bet: number;
  verdict: BetVerdict;
}

/**
 * Compare a bet with the ramp. The recommendation is kept within the table
 * limits (you can't bet below the minimum or above the maximum).
 */
export function checkBet(
  bet: number,
  trueCount: number,
  ramp: RampSettings,
  limits: { minBet: number; maxBet: number },
): BetCheck {
  const units = recommendedUnits(trueCount, ramp.maxUnits);
  const recommended = Math.min(limits.maxBet, Math.max(limits.minBet, units * ramp.unit));
  let verdict: BetVerdict = 'right';
  if (bet < recommended * (1 - BET_TOLERANCE)) verdict = 'under';
  else if (bet > recommended * (1 + BET_TOLERANCE)) verdict = 'over';
  return { trueCount, units, recommended, bet, verdict };
}
