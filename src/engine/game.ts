// The game itself: runs one round at a time and keeps the bankroll.
//
// Money model (think of it like a brokerage cash account):
//   - Placing a bet, doubling, splitting or taking insurance MOVES chips from
//     the bankroll onto the table straight away.
//   - At settlement, each bet's "payout" is what comes BACK to the bankroll:
//       lose = 0, push = stake, win = 2x stake, blackjack = stake + 1.5x stake.
//   So the bankroll is always "chips you could walk away with right now".

import { cardValue, type Card } from './cards';
import { decksRemaining, hiLoCount, hiLoValue, trueCount } from './count';
import { dealerShouldHit } from './dealer';
import { handValue, isBlackjack, isBust } from './hand';
import type { Rng } from './random';
import { DEFAULT_RULES, type Rules } from './rules';
import { Shoe } from './shoe';

/** Where we are in a round. The UI shows different buttons for each phase. */
export type Phase = 'betting' | 'insurance' | 'playerTurn' | 'roundOver';

export type Outcome = 'blackjack' | 'win' | 'push' | 'lose' | 'bust';

export interface PlayerHand {
  /** Permanent ID for this hand (unique in the session), so the screen can follow it when hands are inserted by a split. */
  id: number;
  /** Which betting spot it belongs to (0 = the first spot, played first). Split hands stay on their spot. */
  spot: number;
  cards: Card[];
  bet: number;
  doubled: boolean;
  /** Hands created by splitting can't count as a natural blackjack. */
  fromSplit: boolean;
  /** Split aces get exactly one card each. */
  splitAces: boolean;
  done: boolean;
  outcome: Outcome | null;
  /** Chips returned to the bankroll when the round settled (stake included). */
  payout: number;
}

export interface GameOptions {
  rules?: Partial<Rules>;
  /** Supply a specific shoe (tests use Shoe.stacked to choose the cards). */
  shoe?: Shoe;
  rng?: Rng;
  bankroll?: number;
  /** Chips bought in so far this session (defaults to the starting bankroll). */
  totalBoughtIn?: number;
}

/**
 * How a double or split is paid for when your bankroll can't cover it:
 * buy in more chips on the spot, or (doubles only) double for less.
 */
export interface MidHandFunding {
  /** Chips to buy in first; must bring the bankroll up to what's needed. */
  buyIn?: number;
  /** Double with whatever's left in the bankroll (doubles only). */
  forLess?: boolean;
}

/** The split-ace table rules. */
export type SplitAceRules = Pick<Rules, 'hitSplitAces' | 'resplitAces'>;

/** The count at one moment (saved with each trainer decision). */
export interface CountSnapshot {
  runningCount: number;
  decksRemaining: number;
  trueCount: number;
}

export class BlackjackGame {
  /** The table rules. Read-only from outside; limits change through setTableLimits(). */
  private currentRules: Rules;
  /** New table limits waiting for the current hand to finish, or null. */
  private nextTableLimits: { minBet: number; maxBet: number } | null = null;
  /** New split-ace rules waiting for the current hand to finish, or null. */
  private nextSplitAceRules: SplitAceRules | null = null;
  readonly shoe: Shoe;
  bankroll: number;
  /** Everything bought in this session, to see if you're up or down. */
  totalBoughtIn: number;
  phase: Phase = 'betting';

  playerHands: PlayerHand[] = [];
  activeHandIndex = 0;
  dealerCards: Card[] = [];
  /** False while the dealer's second card is face down. */
  holeCardRevealed = false;

  /** Insurance taken on each spot (0 = none), in spot order. */
  insuranceBets: number[] = [];
  /** While insurance is being offered: which spot is being asked. */
  insuranceSpot = 0;
  insuranceResult: 'won' | 'lost' | null = null;
  /** Net profit/loss of the most recent round (negative = lost chips). */
  lastRoundNet = 0;
  /** True if the shoe was reshuffled before the current round. */
  reshuffledThisRound = false;
  /** Shuffled since the last round ended (the next round starts on a fresh shoe). */
  private shuffledForNextRound = false;
  /** Counts rounds dealt (1 = first round). Lets the screen tell rounds apart. */
  roundNumber = 0;

  private bankrollAtRoundStart = 0;
  /** Which shuffle the current hole card came from (so the count knows whether it's in the count's shoe). */
  private holeCardShuffle = -1;

  constructor(options: GameOptions = {}) {
    this.currentRules = { ...DEFAULT_RULES, ...options.rules };
    this.shoe = options.shoe ?? new Shoe(this.rules.numDecks, this.rules.penetration, options.rng);
    this.bankroll = options.bankroll ?? this.rules.startingBankroll;
    this.totalBoughtIn = options.totalBoughtIn ?? this.bankroll;
  }

  // ---------- Read-only helpers for the UI ----------

  get activeHand(): PlayerHand | undefined {
    return this.playerHands[this.activeHandIndex];
  }

  /** Betting circles at the table this round, including any left empty. */
  seatCount = 1;

  /** How many spots are being played this round. */
  get spotCount(): number {
    return new Set(this.playerHands.map((h) => h.spot)).size;
  }

  /** The hand being asked about insurance (spots are asked one at a time). */
  get insuranceHand(): PlayerHand | undefined {
    return this.phase === 'insurance' ? this.playerHands[this.insuranceSpot] : undefined;
  }

  /** All insurance taken this round, across every spot. */
  get insuranceBet(): number {
    return this.insuranceBets.reduce((a, b) => a + b, 0);
  }

  get rules(): Readonly<Rules> {
    return this.currentRules;
  }

  /** Limits chosen during a hand that will apply once it's over (null if none). */
  get pendingTableLimits(): { minBet: number; maxBet: number } | null {
    return this.nextTableLimits;
  }

  /**
   * Change the table minimum and maximum bet. Between hands this applies at
   * once (to the next bet); during a hand it waits until the hand is settled,
   * so a round in progress is never changed.
   */
  setTableLimits(limits: { minBet: number; maxBet: number }): void {
    const { minBet, maxBet } = limits;
    if (!Number.isInteger(minBet) || minBet < 1) throw new Error('Minimum bet must be a whole number of at least 1');
    // Infinity = no table maximum.
    if ((!Number.isInteger(maxBet) && maxBet !== Infinity) || maxBet <= minBet) {
      throw new Error('Maximum bet must be greater than the minimum');
    }
    if (this.canBuyIn()) {
      this.currentRules = { ...this.currentRules, minBet, maxBet };
      this.nextTableLimits = null;
    } else {
      this.nextTableLimits = { minBet, maxBet };
    }
  }

  /** Split-ace rules chosen during a hand that will apply once it's over (null if none). */
  get pendingSplitAceRules(): SplitAceRules | null {
    return this.nextSplitAceRules;
  }

  /**
   * Change the split-ace rules (one card only or play normally; re-splitting
   * aces allowed or not). Like the table limits: between hands this applies at
   * once, during a hand it waits until the hand is settled.
   */
  setSplitAceRules(rules: SplitAceRules): void {
    if (this.canBuyIn()) {
      this.currentRules = { ...this.currentRules, ...rules };
      this.nextSplitAceRules = null;
    } else {
      this.nextSplitAceRules = { ...rules };
    }
  }

  /** The bankroll just before the current (or last) round's bet was placed. */
  get bankrollBeforeRound(): number {
    return this.bankrollAtRoundStart;
  }

  /** Profit (+) or loss (-) for the session: bankroll minus everything bought in. */
  get sessionResult(): number {
    return this.bankroll - this.totalBoughtIn;
  }

  // ---------- Card counting (Hi-Lo) ----------

  /**
   * Running count of every card you've seen since the last shuffle.
   * The dealer's face-down card isn't seen yet, so it's left out until revealed.
   * A reshuffle starts the count again from zero.
   */
  get runningCount(): number {
    let count = hiLoCount(this.shoe.dealtSinceShuffle());
    const hole = this.dealerCards[1];
    if (hole && !this.holeCardRevealed && this.holeCardShuffle === this.shoe.shuffleCount) {
      count -= hiLoValue(hole);
    }
    return count;
  }

  /**
   * Reshuffle now if the cut card came out, but only between rounds: the
   * round in play always finishes on the same shoe. Returns true if it shuffled.
   * (The screen calls this as soon as a round's cards have settled, so you see
   * the shuffle, and the count go back to 0, before you bet.)
   */
  shuffleIfDue(): boolean {
    if (this.phase !== 'betting' && this.phase !== 'roundOver') return false;
    if (!this.shoe.cutCardReached) return false;
    this.shoe.shuffle();
    this.shuffledForNextRound = true;
    return true;
  }

  /** The shoe was shuffled after the last round (the next round starts a new shoe). */
  get shuffledSinceLastRound(): boolean {
    return this.shuffledForNextRound;
  }

  /** The count right now, as you'd see it: running count, decks left and true count. */
  countSnapshot(): CountSnapshot {
    return { runningCount: this.runningCount, decksRemaining: this.decksRemaining, trueCount: this.trueCount };
  }

  get decksRemaining(): number {
    return decksRemaining(this.shoe.cardsRemaining);
  }

  /** Running count divided by decks remaining. */
  get trueCount(): number {
    return trueCount(this.runningCount, this.shoe.cardsRemaining);
  }

  /** Buying more chips is only allowed between hands. */
  canBuyIn(): boolean {
    return this.phase === 'betting' || this.phase === 'roundOver';
  }

  get dealerUpCard(): Card | undefined {
    return this.dealerCards[0];
  }

  /** Why a bet is not allowed, or null if it's fine. */
  betError(amount: number): string | null {
    if (this.phase !== 'betting' && this.phase !== 'roundOver') return 'A round is already in progress';
    if (!Number.isFinite(amount) || amount <= 0) return 'Bet must be a positive amount';
    if (amount < this.rules.minBet) return `Minimum bet is ${this.rules.minBet}`;
    if (amount > this.rules.maxBet) return `Maximum bet is ${this.rules.maxBet}`;
    if (amount > this.bankroll) return 'Not enough chips';
    return null;
  }

  /**
   * Why a set of bets (one per spot) is not allowed, or null if it's fine.
   * A bet of 0 is an empty circle: that spot sits the round out. At least one
   * spot must be played; the table minimum and maximum apply to each spot
   * played, and together the bets must fit your bankroll.
   */
  betsError(bets: readonly number[]): string | null {
    if (bets.length < 1 || bets.length > MAX_SPOTS) return `Play 1 to ${MAX_SPOTS} spots`;
    const played = bets.filter((b) => b !== 0);
    if (played.length === 0) return 'Place a bet';
    for (const bet of played) {
      const error = this.betError(bet);
      if (error && error !== 'Not enough chips') return error;
    }
    if (bets.reduce((a, b) => a + b, 0) > this.bankroll) return 'Not enough chips';
    return null;
  }

  canTakeInsurance(): boolean {
    const hand = this.insuranceHand;
    return hand !== undefined && this.bankroll >= hand.bet / 2;
  }

  canHit(): boolean {
    const hand = this.activeHand;
    if (this.phase !== 'playerTurn' || !hand) return false;
    // Split aces get one card only, unless the table lets you play them normally.
    return !hand.splitAces || this.rules.hitSplitAces;
  }

  canStand(): boolean {
    return this.phase === 'playerTurn';
  }

  /** Do the table rules allow a double right now (ignoring whether you can afford it)? */
  doubleAllowedByRules(): boolean {
    const hand = this.activeHand;
    if (this.phase !== 'playerTurn' || !hand) return false;
    if (hand.cards.length !== 2) return false;
    if (hand.splitAces && !this.rules.hitSplitAces) return false;
    if (hand.fromSplit && !this.rules.doubleAfterSplit) return false;
    return true;
  }

  /** Allowed by the rules and you can cover it from your bankroll. */
  canDouble(): boolean {
    return this.doubleAllowedByRules() && this.bankroll >= this.activeHand!.bet;
  }

  /** Do the table rules allow a split right now (ignoring whether you can afford it)? */
  splitAllowedByRules(): boolean {
    const hand = this.activeHand;
    if (this.phase !== 'playerTurn' || !hand) return false;
    if (hand.cards.length !== 2) return false;
    const [a, b] = hand.cards;
    // Any two ten-value cards (e.g. K + Q) may be split, as in most casinos.
    if (cardValue(a) !== cardValue(b)) return false;
    // The split limit is per spot.
    if (this.playerHands.filter((h) => h.spot === hand.spot).length >= this.rules.maxHands) return false;
    if (hand.splitAces && !this.rules.resplitAces) return false;
    return true;
  }

  /** Allowed by the rules and you can cover it from your bankroll. */
  canSplit(): boolean {
    return this.splitAllowedByRules() && this.bankroll >= this.activeHand!.bet;
  }

  /** How many more chips you'd need to double or split the hand being played (0 = you can cover it). */
  get shortfall(): number {
    const hand = this.activeHand;
    if (this.phase !== 'playerTurn' || !hand) return 0;
    return Math.max(0, hand.bet - this.bankroll);
  }

  // ---------- Actions ----------

  /** Add chips to the bankroll. Only between hands; the amount must be positive. */
  buyIn(amount: number): void {
    if (!this.canBuyIn()) throw new Error('You can only buy in between hands');
    if (!Number.isFinite(amount) || amount <= 0) throw new Error('Buy-in must be a positive amount');
    this.bankroll += amount;
    this.totalBoughtIn += amount;
  }

  /**
   * Place the bets and deal the opening cards. One bet plays one spot; an
   * array is one bet per spot (up to 7), played in that order. A spot with
   * a bet of 0 isn't dealt in; its hands keep their spot number, so the
   * screen knows which circle they belong to.
   */
  startRound(bet: number | readonly number[]): void {
    const bets = typeof bet === 'number' ? [bet] : [...bet];
    const error = this.betsError(bets);
    if (error) throw new Error(error);

    // Cut card came out last round? Reshuffle before dealing (if not done already).
    this.shuffleIfDue();
    this.reshuffledThisRound = this.shuffledForNextRound;
    this.shuffledForNextRound = false;

    this.roundNumber++;
    this.bankrollAtRoundStart = this.bankroll;
    this.bankroll -= bets.reduce((a, b) => a + b, 0);
    this.seatCount = bets.length;
    this.playerHands = bets.flatMap((b, spot) => (b > 0 ? [newHand([], b, spot)] : []));
    this.activeHandIndex = 0;
    this.dealerCards = [];
    this.holeCardRevealed = false;
    this.insuranceBets = this.playerHands.map(() => 0);
    this.insuranceSpot = 0;
    this.insuranceResult = null;
    this.lastRoundNet = 0;

    // Casino order: a card to each spot, dealer (face up), a second card to
    // each spot, dealer (face down).
    for (const hand of this.playerHands) hand.cards.push(this.shoe.draw());
    this.dealerCards.push(this.shoe.draw());
    for (const hand of this.playerHands) hand.cards.push(this.shoe.draw());
    this.dealerCards.push(this.shoe.draw());
    this.holeCardShuffle = this.shoe.shuffleCount;

    if (this.dealerUpCard!.rank === 'A' && this.rules.offerInsurance) {
      this.phase = 'insurance';
      return;
    }
    this.afterPeek();
  }

  /**
   * Answer the insurance question for the spot being asked (only asked when
   * the dealer shows an ace). With several spots, each is asked in turn.
   */
  resolveInsurance(take: boolean): void {
    if (this.phase !== 'insurance') throw new Error('Insurance is not being offered');
    if (take) {
      if (!this.canTakeInsurance()) throw new Error('Not enough chips for insurance');
      const stake = this.insuranceHand!.bet / 2;
      this.insuranceBets[this.insuranceSpot] = stake;
      this.bankroll -= stake;
    }
    this.insuranceSpot++;
    if (this.insuranceSpot < this.playerHands.length) return; // ask the next spot
    this.afterPeek();
  }

  hit(): void {
    if (!this.canHit()) throw new Error('Cannot hit now');
    this.activeHand!.cards.push(this.shoe.draw());
    this.autoFinishIfNeeded();
  }

  stand(): void {
    if (!this.canStand()) throw new Error('Cannot stand now');
    this.advanceToNextHand();
  }

  /**
   * Double the bet, take exactly one more card, and the hand is finished.
   * Short of chips? Pass { buyIn } to buy in more first, or { forLess: true }
   * to double with whatever you have left.
   */
  double(funding: MidHandFunding = {}): void {
    if (!this.doubleAllowedByRules()) throw new Error('Cannot double now');
    const hand = this.activeHand!;
    const stake = this.fundMidHand(hand.bet, funding);
    this.bankroll -= stake;
    hand.bet += stake;
    hand.doubled = true;
    hand.cards.push(this.shoe.draw());
    this.advanceToNextHand();
  }

  /** Split a pair into two hands, each with the original bet. Short of chips? Pass { buyIn }. */
  split(funding: Pick<MidHandFunding, 'buyIn'> = {}): void {
    if (!this.splitAllowedByRules()) throw new Error('Cannot split now');
    const hand = this.activeHand!;
    this.fundMidHand(hand.bet, funding);
    const aces = hand.cards[0].rank === 'A';
    this.bankroll -= hand.bet;

    const second = newHand([hand.cards.pop()!], hand.bet, hand.spot);
    second.fromSplit = hand.fromSplit = true;
    second.splitAces = hand.splitAces = aces;
    this.playerHands.splice(this.activeHandIndex + 1, 0, second);

    // The hand being played gets its second card now; the new hand gets its
    // second card when we move on to it.
    hand.cards.push(this.shoe.draw());
    this.autoFinishIfNeeded();
  }

  // ---------- Internals ----------

  /**
   * Make sure a double or split of `needed` chips can be paid for, and return
   * the stake to add. Everything is checked before anything changes.
   *  - No funding: you must already have the chips.
   *  - buyIn: chips bought in mid-hand. This is the ONLY way to buy in during
   *    a hand. They count in the session's total bought in.
   *  - forLess: the stake is whatever is left in the bankroll.
   */
  private fundMidHand(needed: number, { buyIn, forLess }: MidHandFunding): number {
    if (buyIn !== undefined) {
      if (!Number.isFinite(buyIn) || buyIn <= 0) throw new Error('Buy-in must be a positive amount');
      if (this.bankroll + buyIn < needed) throw new Error(`You need at least ${needed - this.bankroll} more`);
      this.bankroll += buyIn;
      this.totalBoughtIn += buyIn;
      // Chips you bought aren't winnings: the round's result leaves them out.
      this.bankrollAtRoundStart += buyIn;
      return needed;
    }
    if (forLess) {
      const stake = Math.min(needed, this.bankroll);
      if (stake <= 0) throw new Error('No chips left to double with');
      return stake;
    }
    if (this.bankroll < needed) throw new Error('Not enough chips');
    return needed;
  }

  /** The dealer checks the hole card for blackjack (only possible with an ace or ten showing). */
  private afterPeek(): void {
    const dealerBJ = isBlackjack(this.dealerCards);
    if (this.insuranceBet > 0) {
      this.insuranceResult = dealerBJ ? 'won' : 'lost';
      // Insurance pays 2:1, so a win returns the stake plus twice the stake.
      if (dealerBJ) this.bankroll += this.insuranceBet * 3;
    }
    if (dealerBJ || this.playerHands.every(isNatural)) {
      this.finishRound();
      return;
    }
    // Play the spots in order. A spot with blackjack has nothing to decide,
    // so it's passed over (it's paid when the round settles).
    this.phase = 'playerTurn';
    this.activeHandIndex = 0;
    this.autoFinishIfNeeded();
  }

  /** Move on automatically when there's no decision left (21, bust, or split aces). */
  private autoFinishIfNeeded(): void {
    const hand = this.activeHand!;
    if (handValue(hand.cards).total >= 21) return this.advanceToNextHand();
    // One card on each split ace: nothing to decide (unless it's another ace you may split again).
    if (hand.splitAces && !this.rules.hitSplitAces && hand.cards.length === 2 && !this.canSplit()) {
      return this.advanceToNextHand();
    }
  }

  private advanceToNextHand(): void {
    this.activeHand!.done = true;
    this.activeHandIndex++;
    const next = this.activeHand;
    if (!next) return this.finishRound();
    if (next.cards.length === 1) next.cards.push(this.shoe.draw());
    this.autoFinishIfNeeded();
  }

  private finishRound(): void {
    this.holeCardRevealed = true;
    const dealerBJ = isBlackjack(this.dealerCards);

    // The dealer only draws if there's a hand still in play that needs beating.
    const handsInPlay = this.playerHands.some((h) => !isBust(h.cards) && !isNatural(h));
    if (!dealerBJ && handsInPlay) {
      while (dealerShouldHit(this.dealerCards, this.rules)) this.dealerCards.push(this.shoe.draw());
    }

    for (const hand of this.playerHands) {
      hand.done = true;
      settleHand(hand, this.dealerCards, dealerBJ, this.rules.blackjackPayout);
      this.bankroll += hand.payout;
    }
    this.lastRoundNet = this.bankroll - this.bankrollAtRoundStart;
    this.phase = 'roundOver';
    // Limits changed during the hand take effect now, ready for the next one.
    if (this.nextTableLimits) {
      this.currentRules = { ...this.currentRules, ...this.nextTableLimits };
      this.nextTableLimits = null;
    }
    if (this.nextSplitAceRules) {
      this.currentRules = { ...this.currentRules, ...this.nextSplitAceRules };
      this.nextSplitAceRules = null;
    }
  }
}

/** Most spots you can play at once: seven, a real table's full house. */
export const MAX_SPOTS = 7;

let nextHandId = 1;
function newHand(cards: Card[], bet: number, spot: number): PlayerHand {
  return { id: nextHandId++, spot, cards, bet, doubled: false, fromSplit: false, splitAces: false, done: false, outcome: null, payout: 0 };
}

function isNatural(hand: PlayerHand): boolean {
  return !hand.fromSplit && isBlackjack(hand.cards);
}

/** Decide one hand's result and how many chips come back. Exported for testing. */
export function settleHand(hand: PlayerHand, dealerCards: Card[], dealerBJ: boolean, blackjackPayout: number): void {
  const player = handValue(hand.cards).total;
  const dealer = handValue(dealerCards).total;
  const natural = isNatural(hand);

  let outcome: Outcome;
  if (player > 21) outcome = 'bust';
  else if (natural && dealerBJ) outcome = 'push';
  else if (natural) outcome = 'blackjack';
  else if (dealerBJ) outcome = 'lose';
  else if (dealer > 21 || player > dealer) outcome = 'win';
  else if (player === dealer) outcome = 'push';
  else outcome = 'lose';

  hand.outcome = outcome;
  hand.payout =
    outcome === 'blackjack' ? hand.bet + hand.bet * blackjackPayout
    : outcome === 'win' ? hand.bet * 2
    : outcome === 'push' ? hand.bet
    : 0;
}
