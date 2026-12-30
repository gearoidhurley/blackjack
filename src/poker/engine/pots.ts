// Splits the chips into a main pot and side pots, and shares them out.
// All amounts are whole chips.

export interface Contribution {
  seat: number;
  /** Everything this player put in during the hand. */
  amount: number;
  folded: boolean;
}

export interface Pot {
  amount: number;
  /** Seats that can win this pot. */
  eligible: number[];
}

export interface SharedPot extends Pot {
  winners: number[];
}

/**
 * One pot for each different amount the remaining players put in. The part of
 * a bet that nobody else matched is not a pot: it goes back to the bettor.
 */
export function buildPots(contributions: Contribution[]): { pots: Pot[]; refund: { seat: number; amount: number } | null } {
  const live = contributions.filter((c) => !c.folded && c.amount > 0);
  if (live.length === 0) throw new Error('Nobody is left to win the pot');

  const biggest = live.reduce((a, b) => (b.amount > a.amount ? b : a));
  const nextBiggest = Math.max(0, ...contributions.filter((c) => c !== biggest).map((c) => c.amount));
  const uncalled = Math.max(0, biggest.amount - nextBiggest);
  const paidBy = (c: Contribution) => (c === biggest ? c.amount - uncalled : c.amount);

  const levels = [...new Set(live.map(paidBy))].filter((level) => level > 0).sort((a, b) => a - b);
  const pots = levels.map((level, i) => {
    const below = i === 0 ? 0 : levels[i - 1];
    // Folded chips above the last level still belong to the last pot.
    const cap = i === levels.length - 1 ? Infinity : level;
    return {
      amount: contributions.reduce((sum, c) => sum + Math.max(0, Math.min(paidBy(c), cap) - below), 0),
      eligible: live.filter((c) => paidBy(c) >= level).map((c) => c.seat),
    };
  });
  return { pots, refund: uncalled > 0 ? { seat: biggest.seat, amount: uncalled } : null };
}

/**
 * Gives each pot to its best eligible hand. Ties split the pot, and chips that
 * don't divide evenly go one at a time to the winners, first left of the button.
 *
 * `scores` is indexed by seat. `leftOfButton` lists the seats in that order.
 */
export function sharePots(pots: Pot[], scores: number[], leftOfButton: number[]): { pots: SharedPot[]; payouts: number[] } {
  const payouts = scores.map(() => 0);
  const shared = pots.map((pot) => {
    const best = Math.max(...pot.eligible.map((seat) => scores[seat]));
    const winners = leftOfButton.filter((seat) => pot.eligible.includes(seat) && scores[seat] === best);
    const each = Math.floor(pot.amount / winners.length);
    const oddChips = pot.amount % winners.length;
    winners.forEach((seat, i) => (payouts[seat] += each + (i < oddChips ? 1 : 0)));
    return { ...pot, winners };
  });
  return { pots: shared, payouts };
}
