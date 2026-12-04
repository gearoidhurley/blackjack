// What the betting area shows between hands, and what pressing Deal does.
// Plain functions (no React), so the rules can be tested on their own.
import type { ChipValue } from './chips';

export interface BetweenHandsInput {
  /** The round is over (or none has been played): you may bet. */
  betting: boolean;
  /** Cards are still moving after the last action. */
  busy: boolean;
  /** You've started your next bet (a chip, Rebet or New bet). */
  betStarted: boolean;
  /** Last hand's cards are still on the table. */
  handsOnTable: boolean;
  /** Chips on the circles right now (all spots together). */
  bet: number;
  /** Last hand's chips on each circle (an empty list = that circle sat out). */
  lastChips: readonly (readonly ChipValue[])[];
}

export interface BetweenHandsView {
  /** Offer New bet / Rebet / Rebet ×2 (last hand's cards stay up meanwhile). */
  showRebetMenu: boolean;
  /** Show the betting circles (rather than last hand's cards). */
  showSpot: boolean;
}

/**
 * After a hand, last hand's cards stay up with New bet / Rebet until you
 * start your next bet. Rebet is offered if ANY circle had chips last hand
 * (not just the first: with several spots the first may have sat out).
 *
 * Safety net: between hands there is always a way to bet. If the menu can't
 * be offered, the betting circles show straight away.
 */
export function betweenHandsView(s: BetweenHandsInput): BetweenHandsView {
  const ready = s.betting && !s.busy;
  const hadBet = s.lastChips.some((chips) => chips.length > 0);
  const showRebetMenu = ready && s.handsOnTable && !s.betStarted && s.bet === 0 && hadBet;
  const showSpot = !s.handsOnTable || s.betStarted || (ready && !showRebetMenu);
  return { showRebetMenu, showSpot };
}

/**
 * What a press of Deal does. A press is never thrown away: while chips are
 * still flying to the circles (e.g. straight after Rebet) it waits and deals
 * as soon as they land.
 */
export function dealPress(s: { betReady: boolean; chipsMoving: boolean; busy: boolean }): 'deal' | 'wait' | 'not-ready' {
  if (!s.betReady) return 'not-ready';
  return s.chipsMoving || s.busy ? 'wait' : 'deal';
}

/** Extra time after an animation should have ended before we stop waiting for it regardless. */
export const ANIMATION_GRACE_MS = 300;

export interface AnimationClock {
  /** Jump to the end now (e.g. the page was hidden). Safe to call more than once. */
  finish: () => void;
  /** Stop without finishing (the screen is going away, or a new clock replaces this one). */
  cancel: () => void;
}

/**
 * Waits for an animation that should end at `endsAt` (on the `now()` clock),
 * calling `onTick(time)` about 60 times a second and `onDone()` exactly once at
 * the end. It can't hang: even if the ticks never see the end time (a paused
 * or throttled page, a clock that stops), a fallback timer calls `onDone()`
 * shortly after the animation should have finished.
 */
export function runAnimationClock(
  endsAt: number,
  now: () => number,
  onTick: (time: number) => void,
  onDone: () => void,
): AnimationClock {
  let over = false;
  const stop = () => {
    over = true;
    clearInterval(tick);
    clearTimeout(fallback);
  };
  const finish = () => {
    if (over) return;
    stop();
    onDone();
  };
  const tick = setInterval(() => {
    const t = now();
    if (t >= endsAt) finish();
    else onTick(t);
  }, 16);
  const fallback = setTimeout(finish, Math.max(0, endsAt - now()) + ANIMATION_GRACE_MS);
  return { finish, cancel: stop };
}

/**
 * The figure under a playing circle: during the hand, what's bet on it; once
 * the hand has settled, what came back (0 if it was all lost, so a lost bet
 * doesn't sit in the circle looking stuck).
 */
export function seatStake(hands: readonly { bet: number; payout: number }[], settled: boolean): number {
  return hands.reduce((sum, h) => sum + (settled ? h.payout : h.bet), 0);
}
