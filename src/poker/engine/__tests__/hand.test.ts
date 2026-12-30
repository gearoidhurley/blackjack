import { describe, expect, it } from 'vitest';
import { applyAction, legalActions, startHand } from '../hand';
import { call, check, deal, fold, play, raiseTo, stackedDeck } from './helpers';

// Seats with the button in seat 0: 1 is the small blind, 2 the big blind, 3 acts first.

describe('blinds and order', () => {
  it('posts blinds left of the button and starts with the next player', () => {
    const hand = deal([200, 200, 200, 200]);
    expect(hand.players.map((p) => p.streetBet)).toEqual([0, 1, 2, 0]);
    expect(hand.toAct).toBe(3);
  });
  it('heads-up: the button is the small blind, first to act before the flop and last after', () => {
    let hand = deal([200, 200]);
    expect(hand.players.map((p) => p.streetBet)).toEqual([1, 2]);
    expect(hand.toAct).toBe(0);
    hand = play(hand, call);
    expect(hand.toAct).toBe(1);
    hand = play(hand, check);
    expect(hand.street).toBe('flop');
    expect(hand.toAct).toBe(1);
    expect(play(hand, check).toAct).toBe(0);
  });
  it('skips empty seats', () => {
    const hand = deal([200, 0, 200, 0, 200]);
    expect(hand.players.map((p) => p.streetBet)).toEqual([0, 0, 1, 0, 2]);
    expect(hand.toAct).toBe(0);
    expect(hand.players[1].hole).toEqual([]);
  });
});

describe('big blind option', () => {
  const limped = () => play(deal([200, 200, 200]), call, call);
  it('lets the big blind check or raise when everyone just calls', () => {
    const hand = limped();
    expect(hand.toAct).toBe(2);
    expect(hand.street).toBe('preflop');
    expect(legalActions(hand)).toEqual({ fold: false, check: true, call: 0, raise: { min: 4, max: 200 } });
  });
  it('goes to the flop after a check', () => {
    const hand = play(limped(), check);
    expect(hand.street).toBe('flop');
    expect(hand.board).toHaveLength(3);
    expect(hand.toAct).toBe(1);
  });
  it('gives the callers another turn after a raise', () => {
    const hand = play(limped(), raiseTo(8));
    expect(hand.toAct).toBe(0);
    expect(legalActions(hand).call).toBe(6);
  });
});

describe('minimum raise', () => {
  it('is one big blind for the first raise, then the size of the last raise', () => {
    let hand = deal([200, 200, 200, 200]);
    expect(legalActions(hand).raise).toEqual({ min: 4, max: 200 });
    expect(() => play(hand, raiseTo(3))).toThrow();
    hand = play(hand, raiseTo(7)); // a raise of 5
    expect(legalActions(hand).raise).toEqual({ min: 12, max: 200 });
    expect(() => play(hand, raiseTo(11))).toThrow();
    hand = play(hand, raiseTo(20)); // a raise of 13
    expect(legalActions(hand).raise).toEqual({ min: 33, max: 200 });
  });
  it('resets to one big blind on each new street', () => {
    let hand = play(deal([200, 200, 200]), raiseTo(20), call, call);
    expect(legalActions(hand).raise).toEqual({ min: 2, max: 180 });
    hand = play(hand, raiseTo(10));
    expect(legalActions(hand).raise).toEqual({ min: 20, max: 180 });
  });
  it('allows any all-in, even below the minimum raise', () => {
    const hand = play(deal([14, 200, 200, 200]), raiseTo(10));
    expect(legalActions(hand).raise).toEqual({ min: 14, max: 14 });
  });
});

describe('short all-ins', () => {
  it('do not reopen the betting for someone who already acted', () => {
    let hand = play(deal([14, 200, 200, 200]), raiseTo(10), raiseTo(14));
    // The small blind has not acted yet, so can still raise: 14 plus the last full raise of 8.
    expect(legalActions(hand).raise).toEqual({ min: 22, max: 200 });
    hand = play(hand, fold, call);
    expect(hand.toAct).toBe(3);
    expect(legalActions(hand)).toEqual({ fold: true, check: false, call: 4, raise: null });
    expect(() => play(hand, raiseTo(50))).toThrow();
    expect(play(hand, call).street).toBe('flop');
  });
  it('reopen the betting when they add up to a full raise', () => {
    const hand = play(deal([14, 18, 200, 200]), raiseTo(10), raiseTo(14), raiseTo(18), call);
    expect(hand.toAct).toBe(3);
    expect(legalActions(hand)).toEqual({ fold: true, check: false, call: 8, raise: { min: 26, max: 200 } });
  });
  it('reopen the betting when the all-in is itself a full raise', () => {
    const hand = play(deal([18, 200, 200, 200]), raiseTo(10), raiseTo(18), fold, call);
    expect(legalActions(hand).raise).toEqual({ min: 26, max: 200 });
  });
  it('of less than one big blind do not reopen the betting for a player who checked', () => {
    // Seat 2 has 1 chip left on the flop.
    let hand = play(deal([200, 200, 3]), call, call, check);
    hand = play(hand, check, raiseTo(1), call);
    expect(hand.toAct).toBe(1);
    expect(legalActions(hand)).toEqual({ fold: true, check: false, call: 1, raise: null });
  });
});

describe('short blinds', () => {
  it('still make callers pay the full big blind', () => {
    const hand = deal([200, 200, 1]);
    expect(legalActions(hand).call).toBe(2);
  });
  it('heads-up, a big blind all-in for the small blind or less ends the betting', () => {
    const hand = deal([200, 1]);
    expect(hand.toAct).toBeNull();
    expect(hand.board).toHaveLength(5);
    expect(hand.players.reduce((sum, p) => sum + p.stack, 0)).toBe(201);
  });
  it('still let the small blind decide when the big blind is all-in for more', () => {
    const hand = deal([200, 2]);
    expect(hand.toAct).toBe(0);
    expect(legalActions(hand)).toEqual({ fold: true, check: false, call: 1, raise: null });
  });
});

describe('ending a hand', () => {
  it('gives the pot to the last player left and returns the uncalled bet', () => {
    const hand = play(deal([200, 200, 200]), raiseTo(50), fold, fold);
    expect(hand.toAct).toBeNull();
    expect(hand.players.map((p) => p.stack)).toEqual([203, 199, 198]);
    expect(hand.result).toMatchObject({ showdown: false, refund: { seat: 0, amount: 48 } });
    expect(hand.board).toEqual([]);
  });
  it('plays three different all-ins into a main and a side pot', () => {
    // Seat 0 (20) has aces, seat 1 (60) kings, seat 2 (100) queens.
    const deck = stackedDeck(['Ah Ad', 'Kh Kd', 'Qh Qd'], '2c 7s 9c Jd 3h');
    const hand = play(deal([20, 60, 100], { deck }), raiseTo(20), raiseTo(60), call);
    expect(hand.result?.pots.map(({ amount, winners }) => ({ amount, winners }))).toEqual([
      { amount: 60, winners: [0] },
      { amount: 80, winners: [1] },
    ]);
    expect(hand.players.map((p) => p.stack)).toEqual([60, 80, 40]);
  });
  it('splits a tied pot and gives the odd chip left of the button', () => {
    // The board plays for both; the folded small blind makes the pot 5.
    const deck = stackedDeck(['2h 3d', '4h 4d', '2d 3h'], 'Ac Ks Qc Jd Th');
    let hand = play(deal([200, 200, 200], { deck }), call, fold, check);
    while (hand.toAct !== null) hand = play(hand, check);
    expect(hand.players.map((p) => p.stack)).toEqual([200, 199, 201]);
  });
  it('lets the best hand win at showdown', () => {
    const deck = stackedDeck(['Ah Ad', 'Kh Kd'], '2c 7s 9c Jd 3h');
    let hand = play(deal([200, 200], { deck }), call, check);
    while (hand.toAct !== null) hand = play(hand, check);
    expect(hand.players.map((p) => p.stack)).toEqual([202, 198]);
    expect(hand.result?.showdown).toBe(true);
  });
});

describe('illegal actions', () => {
  it('are refused', () => {
    const hand = deal([200, 200, 200]);
    expect(() => play(hand, check)).toThrow();
    expect(() => play(hand, raiseTo(201))).toThrow();
    expect(() => play(hand, raiseTo(4.5))).toThrow();
    expect(() => play(play(hand, fold, fold), fold)).toThrow();
    expect(() => play(play(hand, call, call), fold)).toThrow(); // checking is free
  });
  it('are refused when setting up a hand', () => {
    const options = { button: 0, smallBlind: 1, bigBlind: 2, seed: 1 };
    expect(() => startHand({ ...options, stacks: [200, 0] })).toThrow();
    expect(() => startHand({ ...options, stacks: [0, 200, 200] })).toThrow();
    expect(() => startHand({ ...options, stacks: [200.5, 200] })).toThrow();
  });
});

describe('replay', () => {
  it('gives exactly the same hand from the same seed and actions', () => {
    const actions = [raiseTo(6), call, call, check, check, raiseTo(9), call, fold];
    expect(play(deal([200, 200, 200], { seed: 77 }), ...actions)).toEqual(play(deal([200, 200, 200], { seed: 77 }), ...actions));
    expect(deal([200, 200], { seed: 77 }).players).not.toEqual(deal([200, 200], { seed: 78 }).players);
  });
  it('never changes the state it was given', () => {
    const hand = deal([200, 200, 200]);
    const before = structuredClone(hand);
    applyAction(hand, raiseTo(6));
    expect(hand).toEqual(before);
  });
});
