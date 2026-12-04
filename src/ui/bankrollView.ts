// The numbers at the top of the screen: your bankroll, the chips in play, and
// whether you're up or down for the session.
//
//   Up/Down  = settled bankroll - total bought in
//   In play  = settled bankroll - bankroll shown
//
// so Up/Down = bankroll shown + in play - bought in, always. Up/Down only
// changes when a hand settles (its cards have landed) or you buy in; a bet
// on the table is "in play", not lost.

export interface BankrollState {
  /** The engine's bankroll (bets already taken off, winnings already paid). */
  bankroll: number;
  /** The bankroll just before the last action (winnings wait for the cards to land). */
  bankrollBefore: number;
  /** Cards are still moving after the last action. */
  busy: boolean;
  /** Chips you've put out for your next bet that have left your stack. */
  awayFromStack: number;
  /** No hand is being played: the last one is over (or none has started). */
  betweenHands: boolean;
  /** The bankroll just before this hand's bets came off (chips bought mid-hand included). */
  bankrollBeforeRound: number;
}

/**
 * The chips in your stack right now, as you see them. A bet comes off as its
 * chips leave your stack; winnings are only added once the cards have landed.
 */
export function shownBankroll({ bankroll, bankrollBefore, busy, awayFromStack }: BankrollState): number {
  return (busy ? Math.min(bankrollBefore, bankroll) : bankroll) - awayFromStack;
}

/**
 * Your bankroll as of the last settled hand: during a hand (and while its
 * last cards land) that's what you had before betting.
 */
export function settledBankroll(state: BankrollState): number {
  return state.betweenHands && !state.busy ? state.bankroll : state.bankrollBeforeRound;
}

/** Chips on the table (or on their way there): not yet won or lost. */
export function inPlay(state: BankrollState): number {
  return Math.max(0, settledBankroll(state) - shownBankroll(state));
}

/** Profit (+) or loss (-) for the session, counting only settled hands. */
export function upOrDown(state: BankrollState, totalBoughtIn: number): number {
  return settledBankroll(state) - totalBoughtIn;
}
