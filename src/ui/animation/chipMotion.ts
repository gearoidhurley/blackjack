// Chips travelling between your stack and the betting circle.
//
// Display only: the engine doesn't see any of this. Your bet is only taken
// from the bankroll when you press Deal. Until then, these moves decide where
// each chip is drawn and how much the bankroll number shows.
//
// Every move has two moments: when the chip leaves where it was (`leaveAt`)
// and when it arrives (`landAt`), in milliseconds on the page's clock
// (performance.now). Plain logic, no React, so it has its own unit tests.
import type { Rules } from '../../engine';
import { maxAllowedBet, type ChipValue } from '../chips';
import type { Timing } from './schedule';

export interface ChipMove {
  id: number;
  value: ChipValue;
  /** Which betting circle it's going to (or coming back from). 0 = the first spot. */
  spot: number;
  leaveAt: number;
  landAt: number;
}

type ChipTiming = Pick<Timing, 'chipFly' | 'chipGap'>;

export const sumChips = (values: readonly number[]): number => values.reduce((total, v) => total + v, 0);

/**
 * Line chips up to move one after another: each leaves `chipGap` ms after
 * the one before, including any chips from `queuedAfter` still waiting to go.
 * So clicking chips quickly gives a neat, staggered stream.
 */
export function queueChips(
  values: readonly ChipValue[],
  now: number,
  queuedAfter: readonly ChipMove[],
  timing: ChipTiming,
  firstId: number,
  spot: number | readonly number[] = 0,
): ChipMove[] {
  let previous = Math.max(-Infinity, ...queuedAfter.map((m) => m.leaveAt));
  return values.map((value, i) => {
    const leaveAt = Math.max(now, previous + timing.chipGap);
    previous = leaveAt;
    const to = typeof spot === 'number' ? spot : spot[i];
    return { id: firstId + i, value, spot: to, leaveAt, landAt: leaveAt + timing.chipFly };
  });
}

/**
 * Rebet with several spots: each spot gets the chips it had last hand
 * (times 1 or 2). A spot that wasn't played last hand repeats the first
 * spot's bet. Null if there's no last bet, a spot would go over the table
 * maximum, or the total is more than your bankroll.
 */
export function rebetPlan(
  last: readonly (readonly ChipValue[])[],
  times: 1 | 2,
  spots: number,
  bankroll: number,
  rules: Pick<Rules, 'maxBet'>,
): ChipValue[][] | null {
  if (last.length === 0 || last[0].length === 0) return null;
  const plan: ChipValue[][] = [];
  for (let spot = 0; spot < spots; spot++) {
    const chips = Array.from({ length: times }, () => last[spot] ?? last[0]).flat();
    if (sumChips(chips) > rules.maxBet) return null;
    plan.push(chips);
  }
  return sumChips(plan.flat()) <= Math.floor(bankroll) ? plan : null;
}

/**
 * The chips for Rebet (times = 1) or Rebet x2 (times = 2): exactly the chips
 * placed last hand, in the same order, repeated. Null if there's no last bet
 * or you can't cover it (bankroll or table maximum).
 */
export function rebetChips(
  last: readonly ChipValue[],
  times: 1 | 2,
  bankroll: number,
  rules: Pick<Rules, 'maxBet'>,
): ChipValue[] | null {
  if (last.length === 0) return null;
  const chips = Array.from({ length: times }, () => last).flat();
  return sumChips(chips) <= maxAllowedBet(bankroll, rules) ? chips : null;
}

/**
 * Clear the circle: the chips go home top chip first. A chip that hadn't set
 * off yet simply never leaves your stack.
 */
export function returnChips(placed: readonly ChipMove[], now: number, timing: ChipTiming, firstId: number): ChipMove[] {
  const away = placed.filter((m) => m.leaveAt <= now).reverse();
  return queueChips(
    away.map((m) => m.value),
    now,
    [],
    timing,
    firstId,
    away.map((m) => m.spot),
  );
}

export interface Flight {
  move: ChipMove;
  /** 'out' = stack to circle, 'back' = circle to stack. */
  direction: 'out' | 'back';
  /** Its place in the circle's pile (0 = bottom): where it lands, or where it lifts off from. */
  pileIndex: number;
}

export interface ChipPicture {
  /** Chips sitting in the circle, bottom first. */
  onSpot: ChipValue[];
  /** Chips in the air right now. */
  flying: Flight[];
  /** Chips that have left your stack and aren't back yet: the bankroll shows this much less. */
  awayFromStack: number;
  /**
   * The stake shown on the betting spot: chips that have set off for the
   * circle and haven't started back. Stake + bankroll shown always add up.
   */
  staked: number;
  /** Is any chip still waiting or moving? (Deal waits for this.) */
  moving: boolean;
}

/**
 * Where everything is at time `now`.
 * `placed` = the bet being built (in the order placed).
 * `returning` = chips on their way home after Clear (top chip first).
 */
export function chipPicture(placed: readonly ChipMove[], returning: readonly ChipMove[], now: number): ChipPicture {
  const onSpot: ChipValue[] = placed.filter((m) => m.landAt <= now).map((m) => m.value);
  const flying: Flight[] = [];
  placed.forEach((move, i) => {
    if (move.leaveAt <= now && now < move.landAt) flying.push({ move, direction: 'out', pileIndex: i });
  });

  // Returning chips are listed top first; the pile is drawn bottom first.
  const stillOnSpot = returning.filter((m) => m.leaveAt > now).reverse();
  onSpot.push(...stillOnSpot.map((m) => m.value));
  returning.forEach((move, i) => {
    if (move.leaveAt <= now && now < move.landAt) {
      flying.push({ move, direction: 'back', pileIndex: returning.length - 1 - i });
    }
  });

  const awayFromStack =
    sumChips(placed.filter((m) => m.leaveAt <= now).map((m) => m.value)) +
    sumChips(returning.filter((m) => m.landAt > now).map((m) => m.value));

  const staked =
    sumChips(placed.filter((m) => m.leaveAt <= now).map((m) => m.value)) +
    sumChips(stillOnSpot.map((m) => m.value));

  const moving = [...placed, ...returning].some((m) => m.landAt > now);
  return { onSpot, flying, awayFromStack, staked, moving };
}
