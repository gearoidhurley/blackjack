// Table rules in one place. Settings chooses them (presets or one by one);
// the rest of the engine reads from a Rules object instead of hard-coding numbers.

export type DoubleOn = 'any' | '9-11' | '10-11';
export type HoleCard = 'peek' | 'none';
export type SurrenderRule = 'none' | 'late';

export interface Rules {
  numDecks: number;
  /** Fraction of the shoe dealt before the cut card comes out (0.75 = 75%). */
  penetration: number;
  /** false = dealer stands on soft 17 (S17), true = dealer hits soft 17 (H17). */
  dealerHitsSoft17: boolean;
  /** Profit multiple for a natural blackjack: 1.5 = 3:2, 1.2 = 6:5. */
  blackjackPayout: number;
  doubleAfterSplit: boolean;
  /** Which two-card hands may double: any, or only hard 9-11 / 10-11. */
  doubleOn: DoubleOn;
  /**
   * 'peek' (US): the dealer takes a face-down card and checks it for
   * blackjack straight away. 'none' (European, ENHC): the dealer's second
   * card is only dealt after every player has finished.
   */
  holeCard: HoleCard;
  /**
   * No hole card only: when the dealer makes blackjack you lose just your
   * original bet on each spot; chips added by doubling or splitting come back.
   */
  originalBetsOnly: boolean;
  /** 'late': give up your first two cards for half your bet back (after the dealer checks for blackjack). */
  surrender: SurrenderRule;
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
  doubleOn: 'any',
  holeCard: 'peek',
  originalBetsOnly: false,
  surrender: 'none',
  maxHands: 4,
  resplitAces: false,
  hitSplitAces: false,
  offerInsurance: true,
  startingBankroll: 1000,
  minBet: 10,
  maxBet: 500,
};

/** The rules that change how the game is played (and so the right strategy). They change only with a new shoe. */
export type TableRules = Pick<
  Rules,
  'numDecks' | 'dealerHitsSoft17' | 'blackjackPayout' | 'doubleOn' | 'doubleAfterSplit' | 'holeCard' | 'originalBetsOnly' | 'surrender'
>;

/** May a two-card hand with this total double under these rules? (Soft hands only with "any two cards".) */
export function doubleTotalAllowed(doubleOn: DoubleOn | undefined, total: number, soft: boolean): boolean {
  if (!doubleOn || doubleOn === 'any') return true;
  if (soft) return false;
  return doubleOn === '9-11' ? total >= 9 && total <= 11 : total >= 10 && total <= 11;
}
