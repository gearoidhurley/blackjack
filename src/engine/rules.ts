// Table rules in one place. The settings screen (v2) will let you change these;
// the rest of the engine reads from a Rules object instead of hard-coding numbers.

export interface Rules {
  numDecks: number;
  /** Fraction of the shoe dealt before the cut card comes out (0.75 = 75%). */
  penetration: number;
  /** false = dealer stands on soft 17 (S17), true = dealer hits soft 17 (H17). */
  dealerHitsSoft17: boolean;
  /** Profit multiple for a natural blackjack: 1.5 = 3:2, 1.2 = 6:5. */
  blackjackPayout: number;
  doubleAfterSplit: boolean;
  /** Maximum hands a player can end up with from splitting (4 = split up to 3 times). */
  maxHands: number;
  /** Split aces may split again if another ace arrives. */
  resplitAces: boolean;
  /**
   * false = each split ace gets one card only (casino standard);
   * true = split aces are played like any hand (hit and double allowed).
   */
  hitSplitAces: boolean;
  offerInsurance: boolean;
  startingBankroll: number;
  minBet: number;
  maxBet: number;
}

export const DEFAULT_RULES: Rules = {
  numDecks: 6,
  penetration: 0.75,
  dealerHitsSoft17: false,
  blackjackPayout: 1.5,
  doubleAfterSplit: true,
  maxHands: 4,
  resplitAces: false,
  hitSplitAces: false,
  offerInsurance: true,
  startingBankroll: 1000,
  minBet: 10,
  maxBet: 500,
};
