// The two numbers at the top of the screen: your bankroll and whether you're
// up or down. Both come from the same "shown bankroll", so they always agree:
//   Up/Down = shown bankroll - total bought in.

export interface BankrollState {
  /** The engine's bankroll (bets already taken off, winnings already paid). */
  bankroll: number;
  /** The bankroll just before the last action (winnings wait for the cards to land). */
  bankrollBefore: number;
  /** Cards are still moving after the last action. */
  busy: boolean;
  /** Chips you've put out for your next bet that have left your stack. */
  awayFromStack: number;
}

/**
 * The chips in your stack right now, as you see them. A bet comes off as its
 * chips leave your stack; winnings are only added once the cards have landed.
 */
export function shownBankroll({ bankroll, bankrollBefore, busy, awayFromStack }: BankrollState): number {
  return (busy ? Math.min(bankrollBefore, bankroll) : bankroll) - awayFromStack;
}

/** Profit (+) or loss (-) for the session: the bankroll shown minus everything bought in. */
export function upOrDown(state: BankrollState, totalBoughtIn: number): number {
  return shownBankroll(state) - totalBoughtIn;
}
