// Kelly bet sizing: how much of your bankroll to put behind an edge.
//
// Betting a fixed share f of whatever you have now, your money grows per hand
// (on average, on a log scale) by about  EV × f − SD² × f² ÷ 2.
// That's a hill: more is better up to f = EV ÷ SD² ("full Kelly"), then worse,
// and past twice Kelly your bankroll shrinks although every bet has an edge.
// EV and SD are per hand, in units.

/** The share of your bankroll one unit should be at full Kelly, or null without an edge. */
export function kellyShare(ev: number, sd: number): number | null {
  return ev > 0 && sd > 0 ? ev / (sd * sd) : null;
}

/** Average log growth per hand at `k` times Kelly. */
export function growthPerHand(ev: number, sd: number, k: number): number {
  if (ev <= 0 || sd <= 0) return 0;
  return (ev / sd) ** 2 * (k - (k * k) / 2);
}

/** What a typical bankroll is multiplied by after `hands` hands at `k` times Kelly. */
export const typicalGrowth = (ev: number, sd: number, k: number, hands: number): number =>
  Math.exp(growthPerHand(ev, sd, k) * hands);

/** How many times Kelly you're betting now, or null without an edge. */
export function timesKelly(ev: number, sd: number, bankrollUnits: number): number | null {
  const share = kellyShare(ev, sd);
  return share === null || bankrollUnits <= 0 ? null : 1 / bankrollUnits / share;
}

/** A session long enough for growth to show over luck, in round numbers (50,000 to 300,000 hands). */
export function kellyLength(ev: number, sd: number): number {
  if (ev <= 0) return 50_000;
  const wanted = 2 * (sd / ev) ** 2;
  return Math.max(50_000, Math.min(300_000, Math.round(wanted / 50_000) * 50_000));
}

/** The setting in a word. */
export function kellyName(k: number): string {
  if (k <= 0.3) return 'Very cautious';
  if (k <= 0.6) return 'Cautious (half Kelly: what many pros use)';
  if (k <= 0.9) return 'Confident';
  if (k <= 1.1) return 'Full Kelly: the fastest growth';
  if (k < 1.95) return 'Overbetting: more risk, less growth';
  if (k <= 2.05) return 'Twice Kelly: all risk, no growth';
  return 'Reckless: shrinking, even with an edge';
}
