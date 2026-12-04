// Risk of ruin: the chance of losing your whole bankroll before you get
// ahead for good, from the average result and swing per hand.
//
// The standard approximation (from the maths of a random walk with a drift):
//   risk of ruin = exp(−2 × EV × bankroll ÷ SD²)
// and turned around, the bankroll for a chosen risk r:
//   bankroll = −SD² × ln(r) ÷ (2 × EV)
// EV and SD are per hand, in units; the bankroll is in units too. With no
// edge (EV ≤ 0) you will lose it all eventually if you play long enough.

/** Chance (0-1) of losing a bankroll of `bankrollUnits`. */
export function riskOfRuin(evPerHand: number, sdPerHand: number, bankrollUnits: number): number {
  if (bankrollUnits <= 0) return 1;
  if (evPerHand <= 0) return 1;
  if (sdPerHand <= 0) return 0;
  return Math.min(1, Math.exp((-2 * evPerHand * bankrollUnits) / (sdPerHand * sdPerHand)));
}

/** Bankroll (units) for a chosen risk of ruin, or null when there's no edge (no bankroll is enough). */
export function bankrollForRisk(evPerHand: number, sdPerHand: number, risk: number): number | null {
  if (evPerHand <= 0) return null;
  return (-sdPerHand * sdPerHand * Math.log(risk)) / (2 * evPerHand);
}

/** The risks shown in the table: 1%, 5% and 13.5% (the classic "Kelly-ish" figure). */
export const RISK_LEVELS = [0.01, 0.05, 0.135] as const;

/**
 * Hands until your expected win equals one standard deviation of luck
 * ("N0"): after about this many hands skill starts to show over luck.
 */
export function handsToOvercomeLuck(evPerHand: number, sdPerHand: number): number | null {
  if (evPerHand <= 0) return null;
  return (sdPerHand / evPerHand) ** 2;
}
