// Basic strategy, worked out from the table rules (not copied from a book).
//
// For every starting hand and dealer up-card we calculate the average result
// (the "expected value", EV, in bets) of standing, hitting, doubling and
// splitting, and pick the best. Change a rule (decks, H17/S17, double after
// split) and the chart is recalculated.
//
// How the maths works:
//  - The shoe is `numDecks` full decks with your two cards and the dealer's
//    up-card taken out. That's how the number of decks matters: with fewer
//    decks, the cards you can see change the odds more.
//  - Every later card is drawn with those same odds (we don't keep removing
//    cards as the hand goes on). This is the standard "infinite deck after the
//    first cards" shortcut and gets the published charts right.
//  - The dealer has already peeked: with an ace or ten showing, we know the
//    dealer does NOT have blackjack, so the hole card can't complete one.
//  - Splitting: each new hand starts with one card of the pair, and we work
//    out the best play from there (doubling only if double-after-split is on;
//    split aces get one card, unless the table lets you play them normally). Re-splitting is left out; it almost never
//    changes the right play.
//  - No hole card (European): if the dealer turns out NOT to have blackjack,
//    the hand plays exactly as above. If they do, you lose whatever you put
//    out (two bets after doubling or splitting, unless only original bets
//    are lost). So each play's value is
//      P(no blackjack) x value above - P(blackjack) x chips at risk.
//    Hitting and standing risk one bet either way, so only doubling,
//    splitting and surrendering change.
//  - Surrender is worth exactly -0.5 (half the bet back).
import { doubleTotalAllowed, type Rules } from '../rules';

/** Card values 1 (ace) to 10 (ten, jack, queen, king). */
export type CardValue = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;
export const CARD_VALUES: readonly CardValue[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

export type Play = 'hit' | 'stand' | 'double' | 'split' | 'surrender';

/** The rules that change the right play. */
export type StrategyRules = Pick<Rules, 'numDecks' | 'dealerHitsSoft17' | 'doubleAfterSplit'> &
  // Split aces: one card only (the default) or played normally; re-splitting allowed or not.
  Partial<Pick<Rules, 'hitSplitAces' | 'resplitAces' | 'doubleOn' | 'holeCard' | 'originalBetsOnly' | 'surrender'>>;

/** Expected value (in bets) of each play; null when it isn't possible. */
export interface PlayValues {
  stand: number;
  hit: number;
  /** -Infinity when the table doesn't allow doubling this total. */
  double: number;
  split: number | null;
  /** null when the table has no surrender. */
  surrender: number | null;
}

/** Chances of each card value coming next, indexed 1-10 (index 0 unused). */
type Odds = number[];

/** Dealer's final result: index 0-4 = 17,18,19,20,21; index 5 = bust. */
type DealerResult = number[];

// ---------------------------------------------------------------------------
// The shoe
// ---------------------------------------------------------------------------

function oddsAfterRemoving(numDecks: number, removed: readonly CardValue[]): Odds {
  const counts = [0, ...CARD_VALUES.map((v) => (v === 10 ? 16 : 4) * numDecks)];
  for (const v of removed) counts[v] = Math.max(0, counts[v] - 1);
  const total = counts.reduce((a, b) => a + b, 0);
  return counts.map((c) => c / total);
}

// A hand as the maths sees it: hard sum (aces as 1) plus whether it holds an ace.
const best = (sum: number, ace: boolean) => (ace && sum + 10 <= 21 ? sum + 10 : sum);
const isSoft = (sum: number, ace: boolean) => ace && sum + 10 <= 21;

// ---------------------------------------------------------------------------
// The dealer
// ---------------------------------------------------------------------------

/** How the dealer finishes, starting from `up`, given they don't have blackjack. */
function dealerResult(up: CardValue, odds: Odds, hitsSoft17: boolean): DealerResult {
  const memo = new Map<string, DealerResult>();

  const finish = (sum: number, ace: boolean): DealerResult => {
    const total = best(sum, ace);
    const result = [0, 0, 0, 0, 0, 0];
    if (total > 21) {
      result[5] = 1;
      return result;
    }
    const mustHit = total < 17 || (total === 17 && hitsSoft17 && isSoft(sum, ace));
    if (!mustHit) {
      result[total - 17] = 1;
      return result;
    }
    const key = `${sum}:${ace}`;
    const known = memo.get(key);
    if (known) return known;
    for (const v of CARD_VALUES) {
      const next = finish(sum + v, ace || v === 1);
      for (let i = 0; i < 6; i++) result[i] += odds[v] * next[i];
    }
    memo.set(key, result);
    return result;
  };

  // The hole card: it can't be the card that would make blackjack (the dealer peeked).
  const holeOdds = [...odds];
  if (up === 1) holeOdds[10] = 0;
  if (up === 10) holeOdds[1] = 0;
  const holeTotal = holeOdds.reduce((a, b) => a + b, 0);

  const result = [0, 0, 0, 0, 0, 0];
  for (const v of CARD_VALUES) {
    if (holeOdds[v] === 0) continue;
    const next = finish(up + v, up === 1 || v === 1);
    for (let i = 0; i < 6; i++) result[i] += (holeOdds[v] / holeTotal) * next[i];
  }
  return result;
}

// ---------------------------------------------------------------------------
// The player
// ---------------------------------------------------------------------------

/** Average result of standing on `total` against the dealer's finishing chances. */
function standValue(total: number, dealer: DealerResult): number {
  if (total > 21) return -1;
  let ev = dealer[5]; // dealer busts: you win
  for (let i = 0; i < 5; i++) {
    const dealerTotal = 17 + i;
    if (total > dealerTotal) ev += dealer[i];
    else if (total < dealerTotal) ev -= dealer[i];
  }
  return ev;
}

/** Calculator for one up-card and one set of odds: stand/hit values for any hand, with memory. */
function playerCalculator(odds: Odds, dealer: DealerResult) {
  const hitMemo = new Map<string, number>();

  const stand = (sum: number, ace: boolean) => standValue(best(sum, ace), dealer);

  /** Best of hitting or standing from here on (no doubling after the first card). */
  const play = (sum: number, ace: boolean): number => {
    if (best(sum, ace) > 21) return -1;
    return Math.max(stand(sum, ace), hit(sum, ace));
  };

  /** Take one card, then keep playing as well as possible. */
  const hit = (sum: number, ace: boolean): number => {
    if (best(sum, ace) > 21) return -1;
    const key = `${sum}:${ace}`;
    const known = hitMemo.get(key);
    if (known !== undefined) return known;
    let ev = 0;
    for (const v of CARD_VALUES) ev += odds[v] * play(sum + v, ace || v === 1);
    hitMemo.set(key, ev);
    return ev;
  };

  /** Double: twice the bet, exactly one more card. */
  const double = (sum: number, ace: boolean): number => {
    let ev = 0;
    for (const v of CARD_VALUES) ev += odds[v] * 2 * stand(sum + v, ace || v === 1);
    return ev;
  };

  return { stand, hit, double, play };
}

// ---------------------------------------------------------------------------
// One decision
// ---------------------------------------------------------------------------

const cache = new Map<string, PlayValues>();

/**
 * The value of each play for a two-card hand (`a`, `b`) against `up`.
 * Hands of three or more cards use the two-card hand with the same total
 * (see `representativeCards`), the usual way charts are made.
 */
export function playValues(rules: StrategyRules, a: CardValue, b: CardValue, up: CardValue): PlayValues {
  const hitSplitAces = rules.hitSplitAces ?? false;
  const doubleOn = rules.doubleOn ?? 'any';
  const noHoleCard = rules.holeCard === 'none';
  const key = [
    rules.numDecks,
    rules.dealerHitsSoft17,
    rules.doubleAfterSplit,
    hitSplitAces,
    doubleOn,
    noHoleCard,
    rules.originalBetsOnly ?? false,
    rules.surrender ?? 'none',
    `${a},${b}`,
    up,
  ].join('|');
  const known = cache.get(key);
  if (known) return known;

  const odds = oddsAfterRemoving(rules.numDecks, [a, b, up]);
  const dealer = dealerResult(up, odds, rules.dealerHitsSoft17);
  const calc = playerCalculator(odds, dealer);
  const sum = a + b;
  const ace = a === 1 || b === 1;

  let split: number | null = null;
  if (a === b) {
    // Each new hand: one card of the pair plus a fresh card, then the best play.
    let oneHand = 0;
    for (const v of CARD_VALUES) {
      const s = a + v;
      const hasAce = a === 1 || v === 1;
      let ev: number;
      // Split aces: one card only, unless the table lets you play them normally (A+10 is 21, not blackjack).
      if (a === 1 && !hitSplitAces) ev = calc.stand(s, hasAce);
      else {
        ev = calc.play(s, hasAce);
        if (rules.doubleAfterSplit && doubleTotalAllowed(doubleOn, best(s, hasAce), isSoft(s, hasAce))) {
          ev = Math.max(ev, calc.double(s, hasAce));
        }
      }
      oneHand += odds[v] * ev;
    }
    split = 2 * oneHand;
  }

  let values: PlayValues = {
    stand: calc.stand(sum, ace),
    hit: calc.hit(sum, ace),
    double: doubleTotalAllowed(doubleOn, best(sum, ace), isSoft(sum, ace)) ? calc.double(sum, ace) : -Infinity,
    split,
    surrender: rules.surrender === 'late' ? -0.5 : null,
  };
  // No hole card: the dealer may still have blackjack (an ace or ten showing).
  const pBJ = !noHoleCard ? 0 : up === 1 ? odds[10] : up === 10 ? odds[1] : 0;
  if (pBJ > 0) {
    const extraLost = rules.originalBetsOnly ? 1 : 2;
    const mix = (ev: number, atRisk: number) => (1 - pBJ) * ev - pBJ * atRisk;
    values = {
      stand: mix(values.stand, 1),
      hit: mix(values.hit, 1),
      double: mix(values.double, extraLost),
      split: values.split === null ? null : mix(values.split, extraLost),
      // Surrendered before the dealer's second card: half back whatever it is.
      surrender: values.surrender,
    };
  }
  cache.set(key, values);
  return values;
}

/** What you're allowed to do right now. */
export interface Options {
  canDouble: boolean;
  canSplit: boolean;
  /** Surrender is open right now (first two cards, the table allows it). */
  canSurrender?: boolean;
}

/** The best allowed play from a set of values. Ties go to the simpler play. */
export function bestOf(values: PlayValues, options: Options): Play {
  let play: Play = values.hit > values.stand ? 'hit' : 'stand';
  let ev = Math.max(values.hit, values.stand);
  if (options.canDouble && values.double > ev) {
    play = 'double';
    ev = values.double;
  }
  if (options.canSplit && values.split !== null && values.split > ev) {
    play = 'split';
    ev = values.split;
  }
  if (options.canSurrender && values.surrender !== null && values.surrender > ev) play = 'surrender';
  return play;
}

// ---------------------------------------------------------------------------
// Hands of any size, and the chart
// ---------------------------------------------------------------------------

/** Value of a card for strategy purposes (J, Q, K count as 10; ace as 1). */
export function strategyValue(rank: string): CardValue {
  if (rank === 'A') return 1;
  if (rank === 'J' || rank === 'Q' || rank === 'K') return 10;
  return Number(rank) as CardValue;
}

/**
 * Which two cards to calculate with for a given total. Pairs use the pair;
 * soft totals use ace + the rest; hard totals use a typical non-pair hand
 * (e.g. 16 = 10 + 6, 9 = 4 + 5).
 */
export function representativeCards(total: number, soft: boolean): [CardValue, CardValue] {
  if (soft) return total === 12 ? [1, 1] : [1, (total - 11) as CardValue];
  if (total >= 12) return total === 20 ? [10, 10] : [10, (total - 10) as CardValue];
  const low: Record<number, [CardValue, CardValue]> = {
    4: [2, 2],
    5: [2, 3],
    6: [2, 4],
    7: [2, 5],
    8: [3, 5],
    9: [4, 5],
    10: [4, 6],
    11: [5, 6],
  };
  return low[total];
}

export interface HandShape {
  /** Card values in the hand. */
  cards: readonly CardValue[];
  up: CardValue;
}

/** The hand's total and whether it's soft. */
export function totalOf(cards: readonly CardValue[]): { total: number; soft: boolean } {
  const sum = cards.reduce<number>((a, b) => a + b, 0);
  const ace = cards.includes(1);
  return { total: best(sum, ace), soft: isSoft(sum, ace) };
}

/** Basic strategy for any hand, given what's allowed right now. */
export function basicPlay(rules: StrategyRules, hand: HandShape, options: Options): Play {
  return bestOf(valuesFor(rules, hand), options);
}

/** The play values used for a hand (its own two cards, or the typical hand with its total). */
export function valuesFor(rules: StrategyRules, { cards, up }: HandShape): PlayValues {
  if (cards.length === 2) return playValues(rules, cards[0], cards[1], up);
  const { total, soft } = totalOf(cards);
  const [a, b] = representativeCards(total, soft);
  const values = playValues(rules, a, b, up);
  // A three-card hand can't be split or surrendered, even if its typical two-card hand could.
  return { ...values, split: null, surrender: null };
}

/** One chart cell, in the short form printed on strategy cards. */
export type ChartCell = 'H' | 'S' | 'D' | 'Ds' | 'P' | 'Rh' | 'Rs' | 'Rp';

const UP_CARDS: readonly CardValue[] = [2, 3, 4, 5, 6, 7, 8, 9, 10, 1];

function cell(values: PlayValues, pair: boolean): ChartCell {
  // Surrender if allowed; otherwise hit, stand or split.
  if (bestOf(values, { canDouble: true, canSplit: pair, canSurrender: true }) === 'surrender') {
    const otherwise = bestOf(values, { canDouble: false, canSplit: pair });
    return otherwise === 'split' ? 'Rp' : otherwise === 'stand' ? 'Rs' : 'Rh';
  }
  if (pair && bestOf(values, { canDouble: true, canSplit: true }) === 'split') return 'P';
  const withDouble = bestOf(values, { canDouble: true, canSplit: false });
  if (withDouble !== 'double') return withDouble === 'hit' ? 'H' : 'S';
  // Double if allowed; otherwise hit or stand.
  return bestOf(values, { canDouble: false, canSplit: false }) === 'stand' ? 'Ds' : 'D';
}

export interface StrategyChart {
  /** Dealer up-cards in column order: 2-10 then ace. */
  upCards: readonly CardValue[];
  /** Hard totals 5-20. */
  hard: Record<number, ChartCell[]>;
  /** Soft totals 13-20 (A,2 to A,9). */
  soft: Record<number, ChartCell[]>;
  /** Pairs by card value (1 = aces, 10 = tens). */
  pairs: Record<number, ChartCell[]>;
}

/** The whole chart for a set of rules. */
export function strategyChart(rules: StrategyRules): StrategyChart {
  const hard: Record<number, ChartCell[]> = {};
  const soft: Record<number, ChartCell[]> = {};
  const pairs: Record<number, ChartCell[]> = {};
  for (let t = 5; t <= 20; t++) {
    const [a, b] = representativeCards(t, false);
    hard[t] = UP_CARDS.map((up) => cell(playValues(rules, a, b, up), false));
  }
  for (let t = 13; t <= 20; t++) {
    soft[t] = UP_CARDS.map((up) => cell(playValues(rules, 1, (t - 11) as CardValue, up), false));
  }
  for (const v of CARD_VALUES) {
    pairs[v] = UP_CARDS.map((up) => cell(playValues(rules, v, v, up), true));
  }
  return { upCards: UP_CARDS, hard, soft, pairs };
}
