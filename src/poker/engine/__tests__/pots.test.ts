import { describe, expect, it } from 'vitest';
import { seededRng } from '../deck';
import { buildPots, sharePots, type Contribution } from '../pots';

const put = (seat: number, amount: number, folded = false): Contribution => ({ seat, amount, folded });

describe('building side pots', () => {
  it('makes one pot per all-in size', () => {
    const { pots, refund } = buildPots([put(0, 50), put(1, 100), put(2, 200), put(3, 200)]);
    expect(pots).toEqual([
      { amount: 200, eligible: [0, 1, 2, 3] },
      { amount: 150, eligible: [1, 2, 3] },
      { amount: 200, eligible: [2, 3] },
    ]);
    expect(refund).toBeNull();
  });
  it('returns the part of a bet nobody could call', () => {
    const { pots, refund } = buildPots([put(0, 50), put(1, 100), put(2, 200)]);
    expect(pots).toEqual([
      { amount: 150, eligible: [0, 1, 2] },
      { amount: 100, eligible: [1, 2] },
    ]);
    expect(refund).toEqual({ seat: 2, amount: 100 });
  });
  it('keeps folded chips in the pot without letting the folder win', () => {
    const { pots, refund } = buildPots([put(0, 50), put(1, 80, true), put(2, 100), put(3, 100)]);
    expect(pots).toEqual([
      { amount: 200, eligible: [0, 2, 3] },
      { amount: 130, eligible: [2, 3] },
    ]);
    expect(refund).toBeNull();
  });
  it('does not make a new pot for a folded amount', () => {
    expect(buildPots([put(0, 10, true), put(1, 100), put(2, 100)]).pots).toEqual([{ amount: 210, eligible: [1, 2] }]);
  });
});

describe('sharing pots', () => {
  it('gives each pot to its best eligible hand', () => {
    const { pots } = buildPots([put(0, 50), put(1, 100), put(2, 200), put(3, 200)]);
    const { payouts } = sharePots(pots, [900, 800, 700, 600], [1, 2, 3, 0]);
    expect(payouts).toEqual([200, 150, 200, 0]);
  });
  it('splits the main pot while one player wins the side pot', () => {
    const { pots } = buildPots([put(0, 50), put(1, 100), put(2, 100)]);
    expect(sharePots(pots, [900, 900, 100], [1, 2, 0]).payouts).toEqual([75, 175, 0]);
  });
  it('gives an odd chip to the first winner left of the button', () => {
    const pots = [{ amount: 51, eligible: [0, 1, 2] }];
    expect(sharePots(pots, [900, 100, 900], [1, 2, 0]).payouts).toEqual([25, 0, 26]);
    expect(sharePots(pots, [900, 100, 900], [0, 1, 2]).payouts).toEqual([26, 0, 25]);
  });
  it('hands out two odd chips one at a time', () => {
    expect(sharePots([{ amount: 50, eligible: [0, 1, 2] }], [5, 5, 5], [2, 0, 1]).payouts).toEqual([17, 16, 17]);
  });
  it('handles the odd chip of each pot separately', () => {
    const pots = [
      { amount: 31, eligible: [0, 1, 2] },
      { amount: 21, eligible: [1, 2] },
    ];
    expect(sharePots(pots, [1, 9, 9], [1, 2, 0]).payouts).toEqual([0, 27, 25]);
  });

  it('matches a slow chip-by-chip calculation on 5,000 random all-ins', () => {
    const rng = seededRng(42);
    const upTo = (n: number) => Math.floor(rng() * n);
    for (let round = 0; round < 5_000; round++) {
      const n = 3 + upTo(4);
      const amounts = Array.from({ length: n }, () => 1 + upTo(30));
      const scores = Array.from({ length: n }, () => upTo(4));
      const top = amounts.indexOf(Math.max(...amounts));
      const folded = amounts.map((_, seat) => seat !== top && rng() < 0.3);
      const { pots, refund } = buildPots(amounts.map((amount, seat) => put(seat, amount, folded[seat])));
      const order = amounts.map((_, seat) => seat);
      const { payouts } = sharePots(pots, scores, order);
      if (refund) payouts[refund.seat] += refund.amount;

      // Every single chip level is its own tiny pot, shared as an exact fraction.
      const fair = amounts.map(() => 0);
      for (let level = 1; level <= Math.max(...amounts); level++) {
        const paid = order.filter((seat) => amounts[seat] >= level);
        const live = paid.filter((seat) => !folded[seat]);
        const best = Math.max(...live.map((seat) => scores[seat]));
        const winners = live.filter((seat) => scores[seat] === best);
        for (const seat of winners) fair[seat] += paid.length / winners.length;
      }
      expect(payouts.reduce((a, b) => a + b)).toBe(amounts.reduce((a, b) => a + b));
      // Whole chips can differ from the exact fraction by less than one per pot.
      for (const seat of order) expect(Math.abs(payouts[seat] - fair[seat])).toBeLessThan(pots.length + 1e-9);
    }
  });
});
