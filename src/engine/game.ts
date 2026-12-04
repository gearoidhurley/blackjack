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
import { DEFAULT_RULES, doubleTotalAllowed, type Rules, type TableRules } from './rules';
import { Shoe } from './shoe';

/** Where we are in a round. The UI shows different buttons for each phase. */
export type Phase = 'betting' | 'insurance' | 'playerTurn' | 'roundOver';

export type Outcome = 'blackjack' | 'win' | 'push' | 'lose' | 'bust' | 'surrender';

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
  /** Given up for half the bet back. */
  surrendered: boolean;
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
  /** New table rules waiting for the next shoe, or null. */
  private nextShoeRules: TableRules | null = null;
  /** Each spot's bet when the round was dealt (0 = sat out), before any doubles or splits. */
  private originalBets: number[] = [];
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

  /** Table rules chosen that will start with the next shoe (null if none). */
  get pendingShoeRules(): TableRules | null {
    return this.nextShoeRules;
  }

  /**
   * Change the table rules (decks, soft 17, blackjack payout, doubling, hole
   * card, surrender). Rules never change in the middle of a shoe: they start
   * with the next shuffle. The one exception is a shoe nothing has been dealt
   * from yet, which is simply reshuffled with the new rules.
   */
  setShoeRules(rules: TableRules): void {
    const now = this.currentRules;
    const same = (Object.keys(rules) as (keyof TableRules)[]).every((k) => rules[k] === now[k]);
    if (same && this.shoe.nextShuffleConfig.numDecks === rules.numDecks) {
      this.nextShoeRules = null;
      return;
    }
    this.nextShoeRules = { ...rules };
    this.shoe.setNextShuffle({ numDecks: rules.numDecks, penetration: this.shoe.nextShuffleConfig.penetration });
    if (this.canBuyIn() && this.shoe.dealtSinceShuffle().length === 0) this.newShoe();
  }

  /** Start a new shoe now (between hands), with any rule changes waiting for it. */
  newShoe(): void {
    if (!this.canBuyIn()) throw new Error('You can only change shoes between hands');
    this.shoe.shuffle();
    this.shuffledForNextRound = true;
    this.applyShoeRules();
  }

  /** A new shoe has started: rules waiting for it apply now. */
  private applyShoeRules(): void {
    if (this.nextShoeRules) this.currentRules = { ...this.currentRules, ...this.nextShoeRules };
    this.nextShoeRules = null;
    this.currentRules = { ...this.currentRules, numDecks: this.shoe.numDecks };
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
    this.applyShoeRules();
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
    const { total, soft } = handValue(hand.cards);
    return doubleTotalAllowed(this.rules.doubleOn, total, soft);
  }

  /** Late surrender: your first two cards on a spot (not after a split), when the table allows it. */
  canSurrender(): boolean {
    const hand = this.activeHand;
    if (this.rules.surrender !== 'late' || this.phase !== 'playerTurn' || !hand) return false;
    return hand.cards.length === 2 && !hand.fromSplit && !hand.done;
  }

  /** The table has no hole card: the dealer's second card comes after everyone has played. */
  get noHoleCard(): boolean {
    return this.rules.holeCard === 'none';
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
    this.originalBets = [...bets];
    this.activeHandIndex = 0;
    this.dealerCards = [];
    this.holeCardRevealed = false;
    this.insuranceBets = this.playerHands.map(() => 0);
    this.insuranceSpot = 0;
    this.insuranceResult = null;
    this.lastRoundNet = 0;

    // Casino order: a card to each spot, dealer (face up), a second card to
    // each spot, dealer (face down). With no hole card (European) the
    // dealer's second card waits until every player has finished.
    for (const hand of this.playerHands) hand.cards.push(this.shoe.draw());
    this.dealerCards.push(this.shoe.draw());
    for (const hand of this.playerHands) hand.cards.push(this.shoe.draw());
    if (!this.noHoleCard) {
      this.dealerCards.push(this.shoe.draw());
      this.holeCardShuffle = this.shoe.shuffleCount;
    }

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

  /** Give up the hand: half the bet comes back when the round settles. */
  surrender(): void {
    if (!this.canSurrender()) throw new Error('Cannot surrender now');
    this.activeHand!.surrendered = true;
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

  /**
   * The dealer checks the hole card for blackjack (only possible with an ace
   * or ten showing). With no hole card there's nothing to check yet: play
   * goes straight to the players, and insurance is settled at the end.
   */
  private afterPeek(): void {
    const dealerBJ = !this.noHoleCard && isBlackjack(this.dealerCards);
    if (!this.noHoleCard) this.settleInsurance(dealerBJ);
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

  /** Insurance pays 2:1, so a win returns the stake plus twice the stake. */
  private settleInsurance(dealerBJ: boolean): void {
    if (this.insuranceBet === 0 || this.insuranceResult !== null) return;
    this.insuranceResult = dealerBJ ? 'won' : 'lost';
    if (dealerBJ) this.bankroll += this.insuranceBet * 3;
  }

  private finishRound(): void {
    this.holeCardRevealed = true;
    // No hole card: the dealer's second card now, after everyone has played.
    if (this.dealerCards.length === 1) this.dealerCards.push(this.shoe.draw());
    const dealerBJ = isBlackjack(this.dealerCards);
    this.settleInsurance(dealerBJ);

    // The dealer only draws if there's a hand still in play that needs beating.
    const handsInPlay = this.playerHands.some((h) => !h.surrendered && !isBust(h.cards) && !isNatural(h));
    if (!dealerBJ && handsInPlay) {
      while (dealerShouldHit(this.dealerCards, this.rules)) this.dealerCards.push(this.shoe.draw());
    }

    for (const hand of this.playerHands) {
      hand.done = true;
      settleHand(hand, this.dealerCards, dealerBJ, this.rules.blackjackPayout);
    }
    // European "original bets only": a dealer blackjack takes just the
    // original bet on each spot; doubled and split chips come back.
    if (dealerBJ && this.noHoleCard && this.rules.originalBetsOnly) {
      this.originalBets.forEach((original, spot) => refundToOriginalBet(this.playerHands.filter((h) => h.spot === spot), original));
    }
    for (const hand of this.playerHands) this.bankroll += hand.payout;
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
  return {
    id: nextHandId++,
    spot,
    cards,
    bet,
    doubled: false,
    fromSplit: false,
    splitAces: false,
    surrendered: false,
    done: false,
    outcome: null,
    payout: 0,
  };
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
  if (hand.surrendered) outcome = 'surrender';
  else if (player > 21) outcome = 'bust';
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
    : outcome === 'surrender' ? hand.bet / 2
    : 0;
}

/**
 * "Original bets only" after a dealer blackjack (no-hole-card tables): of the
 * hands lost to the blackjack on one spot, only the original bet is kept by
 * the dealer; the rest (the doubled half, the extra split hands) comes back
 * as a push. Hands already bust or surrendered are left as they were.
 */
function refundToOriginalBet(hands: PlayerHand[], original: number): void {
  let toLose = original;
  for (const hand of hands) {
    if (hand.outcome !== 'lose') continue;
    const lost = Math.min(hand.bet, toLose);
    toLose -= lost;
    hand.payout = hand.bet - lost;
    if (lost === 0) hand.outcome = 'push';
  }
}
