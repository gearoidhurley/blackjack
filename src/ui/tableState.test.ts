import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BlackjackGame, Shoe } from '../engine';
import { cards } from '../engine/__tests__/helpers';
import type { ChipValue } from './chips';
import {
  ANIMATION_GRACE_MS,
  betweenHandsView,
  dealPress,
  runAnimationClock,
  seatStake,
  type BetweenHandsInput,
} from './tableState';

const afterHand: BetweenHandsInput = {
  betting: true,
  busy: false,
  betStarted: false,
  handsOnTable: true,
  bet: 0,
  lastChips: [[100_000]],
};

describe('between hands', () => {
  it('after a hand: last hand stays up with New bet / Rebet', () => {
    expect(betweenHandsView(afterHand)).toEqual({ showRebetMenu: true, showSpot: false });
  });

  it('a lost 100K bet on spot 2 of 2 (spot 1 empty) still offers Rebet: the freeze', () => {
    // Before the fix only the first circle was checked, so this showed neither
    // the menu nor the circles: nothing on screen could start a bet.
    expect(betweenHandsView({ ...afterHand, lastChips: [[], [100_000]] })).toEqual({ showRebetMenu: true, showSpot: false });
  });

  it('once you start your next bet, the circles show', () => {
    expect(betweenHandsView({ ...afterHand, betStarted: true })).toEqual({ showRebetMenu: false, showSpot: true });
  });

  it('first hand of a session: just the circles', () => {
    expect(betweenHandsView({ ...afterHand, handsOnTable: false, lastChips: [] })).toEqual({ showRebetMenu: false, showSpot: true });
  });

  it('during a hand (and while cards land) the hand stays on the table', () => {
    expect(betweenHandsView({ ...afterHand, betting: false })).toEqual({ showRebetMenu: false, showSpot: false });
    expect(betweenHandsView({ ...afterHand, busy: true })).toEqual({ showRebetMenu: false, showSpot: false });
  });

  it('safety net: between hands there is ALWAYS a way to bet, whatever the state', () => {
    const bools = [true, false];
    const lastChipsOptions: ChipValue[][][] = [[], [[]], [[], []], [[5]], [[], [25]], [[], [], [100_000]]];
    for (const betStarted of bools)
      for (const handsOnTable of bools)
        for (const bet of [0, 10])
          for (const lastChips of lastChipsOptions) {
            const view = betweenHandsView({ betting: true, busy: false, betStarted, handsOnTable, bet, lastChips });
            // Either the New bet / Rebet menu, or the circles to bet on.
            expect(view.showRebetMenu || view.showSpot).toBe(true);
          }
  });
});

describe('pressing Deal', () => {
  it('deals at once when the chips have landed', () => {
    expect(dealPress({ betReady: true, chipsMoving: false, busy: false })).toBe('deal');
  });

  it('pressed while Rebet chips are still flying: waits and deals when they land (never dropped)', () => {
    expect(dealPress({ betReady: true, chipsMoving: true, busy: false })).toBe('wait');
  });

  it('no valid bet: nothing to deal', () => {
    expect(dealPress({ betReady: false, chipsMoving: true, busy: false })).toBe('not-ready');
  });
});

describe('waiting for animations can never hang', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('ends on time when the clock runs normally', () => {
    let t = 0;
    const done = vi.fn();
    runAnimationClock(500, () => t, () => {}, done);
    t = 499;
    vi.advanceTimersByTime(16);
    expect(done).not.toHaveBeenCalled();
    t = 500;
    vi.advanceTimersByTime(16);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('the animation never "ends" (clock stuck): the fallback finishes it at length + 300ms', () => {
    const done = vi.fn();
    runAnimationClock(800, () => 0, () => {}, done); // time never moves
    vi.advanceTimersByTime(800 + ANIMATION_GRACE_MS - 1);
    expect(done).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(done).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(10_000);
    expect(done).toHaveBeenCalledTimes(1); // and only once
  });

  it('the page is hidden: skip straight to the end, once', () => {
    const done = vi.fn();
    const clock = runAnimationClock(5000, () => 0, () => {}, done);
    clock.finish();
    clock.finish();
    vi.advanceTimersByTime(10_000);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('cancelled (replaced by a new clock): never fires', () => {
    const done = vi.fn();
    runAnimationClock(100, () => 0, () => {}, done).cancel();
    vi.advanceTimersByTime(10_000);
    expect(done).not.toHaveBeenCalled();
  });

  it('a hand whose animations never report finishing: the next hand can still be bet and dealt', () => {
    // 10,9 vs dealer 10,7: stand and win.
    const game = new BlackjackGame({ bankroll: 1000, shoe: Shoe.stacked(cards('10', '10', '9', '7', '10', '5', '10', '6')) });
    game.startRound(20);
    game.stand();
    let busy = true;
    runAnimationClock(1200, () => 0, () => {}, () => (busy = false)); // stuck clock
    vi.advanceTimersByTime(1200 + ANIMATION_GRACE_MS);
    expect(busy).toBe(false);

    const betting = game.phase === 'roundOver';
    expect(betting).toBe(true);
    expect(betweenHandsView({ betting, busy, betStarted: false, handsOnTable: true, bet: 0, lastChips: [[20]] }).showRebetMenu).toBe(true);
    expect(dealPress({ betReady: true, chipsMoving: false, busy })).toBe('deal');
    game.startRound(20);
    expect(game.phase).not.toBe('roundOver');
  });

  it('Deal pressed while Rebet chips are flying: it waits, then deals when they land', () => {
    let t = 0;
    let chipsMoving = true;
    runAnimationClock(400, () => t, () => {}, () => (chipsMoving = false));
    expect(dealPress({ betReady: true, chipsMoving, busy: false })).toBe('wait'); // queued, not dropped
    t = 400;
    vi.advanceTimersByTime(16);
    expect(dealPress({ betReady: true, chipsMoving, busy: false })).toBe('deal');
  });

  it('Deal pressed while chips fly and the chip animation never finishes: still deals', () => {
    let chipsMoving = true;
    runAnimationClock(400, () => 0, () => {}, () => (chipsMoving = false));
    expect(dealPress({ betReady: true, chipsMoving, busy: false })).toBe('wait');
    vi.advanceTimersByTime(400 + ANIMATION_GRACE_MS);
    expect(dealPress({ betReady: true, chipsMoving, busy: false })).toBe('deal');
  });
});

describe('a lost 100K bet on a multi-spot table', () => {
  it('clears the chips, updates the bankroll, and offers New bet / Rebet', () => {
    // Two spots, only spot 2 bet. Spot 2: 10,6; dealer 9,10. Stand on 16: lose.
    const game = new BlackjackGame({ bankroll: 1_000_000, shoe: Shoe.stacked(cards('10', '9', '6', '10')) });
    game.setTableLimits({ minBet: 1, maxBet: Infinity });
    game.startRound([0, 100_000]);
    const spot2 = game.playerHands.filter((h) => h.spot === 1);
    expect(seatStake(spot2, false)).toBe(100_000); // in the circle during the hand
    game.stand();

    expect(game.phase).toBe('roundOver');
    expect(game.bankroll).toBe(900_000);
    expect(seatStake(spot2, true)).toBe(0); // nothing left in the circle
    const view = betweenHandsView({ betting: true, busy: false, betStarted: false, handsOnTable: true, bet: 0, lastChips: [[], [100_000]] });
    expect(view.showRebetMenu).toBe(true);
  });

  it('a win shows what came back in the circle', () => {
    expect(seatStake([{ bet: 100_000, payout: 200_000 }], true)).toBe(200_000);
    expect(seatStake([{ bet: 50, payout: 50 }, { bet: 50, payout: 0 }], true)).toBe(50);
  });
});
