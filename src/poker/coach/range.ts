// Which hands the coach assumes an opponent could hold, judging only by what
// they did and the type of player they are.
import { HANDS, handClass, topShare } from '../bots/handStrength';
import { CHARTS, frequency } from '../content/ranges';
import { rankOf, suitOf, type Card } from '../engine/cards';
import { evaluate } from '../engine/evaluator';
import type { Street } from '../engine/hand';
import type { PlayerView } from '../engine/view';
import { HABITS, habitsOf, type Habits, type Types } from './playerTypes';

/** How likely each of the 1,326 hands in HANDS is, from 0 to 1. */
export type Weights = Float64Array;

export interface AssumedRange {
  seat: number;
  weights: Weights;
  /** Where each hand sits in this range on the current board: 0 is the strongest, 1 the weakest. */
  place: Float64Array;
  /** Share of all hands they reach this point with before the flop. */
  preflopShare: number;
}

const CLASSES = HANDS.map((hand) => handClass(hand as Card[]));
const TOPS = HANDS.map((hand) => topShare(hand as Card[]));
const BOARD_CARDS: Record<Street, number> = { preflop: 0, flop: 3, turn: 4, river: 5 };

export function assumedRange(view: PlayerView, seat: number, types: Types): AssumedRange {
  const known = new Set([...view.hole, ...view.board]);
  const habits = habitsOf(types, seat);
  let weights = preflopWeights(view, seat, habits);
  const preflopShare = total(weights) / HANDS.length;
  HANDS.forEach((hand, i) => {
    if (known.has(hand[0]) || known.has(hand[1])) weights[i] = 0;
  });

  for (const street of ['flop', 'turn', 'river'] as const) {
    const board = view.board.slice(0, BOARD_CARDS[street]);
    if (board.length < BOARD_CARDS[street]) break;
    const strength = strengthOn(board, weights);
    let raises = 0;
    for (const entry of view.log.filter((e) => e.street === street)) {
      const { type } = entry.action;
      if (entry.seat === seat) {
        const place = placeInRange(strength.scores, weights);
        weights = weights.map((w, i) => w * keep(habits, type, raises, place[i], strength.draws[i] === 1));
      }
      if (type === 'raise') raises++;
    }
  }

  // Strong draws carry on against a bet about as often as good made hands do.
  const now = strengthOn(view.board, weights);
  const place = placeInRange(now.scores, weights).map((p, i) => (now.draws[i] ? Math.min(p, 0.35) : p));
  return { seat, weights, place, preflopShare };
}

const total = (weights: Weights) => weights.reduce((sum, w) => sum + w, 0);

/** 1 for hands between two places in the starting-hand order, and 0 for the rest. */
const slice = ([from, to]: [number, number]): Weights => Float64Array.from(TOPS, (top) => (top > from && top <= to ? 1 : 0));

function preflopWeights(view: PlayerView, seat: number, habits: Habits): Weights {
  const position = view.players[seat].position;
  const before = view.log.filter((entry) => entry.street === 'preflop');
  let weights = slice([0, 1]);
  let raises = 0;
  let limpers = 0;
  let opener = null;
  let raisedAlready = false;
  for (const entry of before) {
    const { type } = entry.action;
    if (entry.seat === seat && type !== 'fold') {
      let step: Weights;
      if (type === 'raise') {
        const villain = raises === 0 ? null : opener;
        const chart =
          habits === HABITS.regular &&
          raises < 2 &&
          limpers === 0 &&
          CHARTS.find((c) => c.hero === position && c.villain === villain);
        step = chart
          ? Float64Array.from(CLASSES, (hand) => frequency(chart, hand, 'raise'))
          : slice(habits.raise[Math.min(raises, 2)]);
      } else if (type === 'check') step = slice([0, 1]).map((w, i) => (TOPS[i] <= habits.raise[0][1] / 2 ? 0.15 : w));
      else {
        const [from, to] = habits.call[Math.min(raises, 2)];
        // The big blind gets a discount, and someone who has already raised folds less.
        const wider = (raises === 1 && position === 'BB') || (raises > 1 && raisedAlready) ? 1.6 : 1;
        step = slice([from, to * wider]);
      }
      const both = weights.map((w, i) => w * step[i]);
      // If the two actions hardly fit together, trust the latest one.
      weights = total(both) > 12 ? both : step;
      if (type === 'raise') raisedAlready = true;
    }
    if (type === 'raise') {
      if (raises === 0) opener = view.players[entry.seat].position;
      raises++;
    } else if (type === 'call' && raises === 0) limpers++;
  }
  return weights;
}

/** The share of a kind of hand that this player plays this way after the flop. */
function keep(habits: Habits, type: string, raises: number, place: number, draw: boolean): number {
  if (type === 'check') return place < 0.2 ? 0.7 : 1;
  const mix = type === 'call' ? habits.callAfterFlop : raises === 0 ? habits.bet : habits.raiseAfterFlop;
  // The very best hands sometimes raise instead of calling.
  if (type === 'call' && place < 0.1) return 0.7;
  return place < mix.top ? 1 : draw ? mix.draws : mix.rest;
}

function strengthOn(board: Card[], weights: Weights): { scores: Float64Array; draws: Uint8Array } {
  const scores = new Float64Array(HANDS.length);
  const draws = new Uint8Array(HANDS.length);
  HANDS.forEach((hand, i) => {
    if (weights[i] === 0) return;
    scores[i] = board.length === 0 ? -TOPS[i] : evaluate([...hand, ...board]);
    draws[i] = isStrongDraw(hand as Card[], board) ? 1 : 0;
  });
  return { scores, draws };
}

/** 0 for the strongest hands in the range and 1 for the weakest. Equal hands share a place. */
function placeInRange(scores: Float64Array, weights: Weights): Float64Array {
  const order = [...weights.keys()].filter((i) => weights[i] > 0).sort((a, b) => scores[b] - scores[a]);
  const place = new Float64Array(weights.length).fill(1);
  const all = total(weights);
  let passed = 0;
  for (let start = 0; start < order.length;) {
    let end = start;
    let tied = 0;
    while (end < order.length && scores[order[end]] === scores[order[start]]) tied += weights[order[end++]];
    for (let i = start; i < end; i++) place[order[i]] = (passed + tied / 2) / all;
    passed += tied;
    start = end;
  }
  return place;
}

/** Four to a flush, or two different ranks that make a straight, using at least one of your own cards. */
export function isStrongDraw(hole: Card[], board: Card[]): boolean {
  if (board.length < 3 || board.length > 4) return false;
  const all = [...hole, ...board];
  if (hole.some((card) => all.filter((other) => suitOf(other) === suitOf(card)).length === 4)) return true;
  const mask = (cards: Card[]) => cards.reduce((bits, card) => bits | (1 << rankOf(card)), 0);
  const [mine, shared] = [mask(all), mask(board)];
  if (hasStraight(mine)) return false;
  let ranks = 0;
  for (let rank = 0; rank < 13; rank++) if (hasStraight(mine | (1 << rank)) && !hasStraight(shared | (1 << rank))) ranks++;
  return ranks >= 2;
}

function hasStraight(ranks: number): boolean {
  const bits = (ranks << 1) | ((ranks >> 12) & 1); // the ace also counts low
  return (bits & (bits >> 1) & (bits >> 2) & (bits >> 3) & (bits >> 4)) !== 0;
}

/** For drawing a range: how much of each starting hand, such as "AKs", is still in it, from 0 to 1. */
export function byStartingHand({ weights }: AssumedRange): Map<string, number> {
  const sums = new Map<string, [sum: number, count: number]>();
  CLASSES.forEach((name, i) => {
    const [sum, count] = sums.get(name) ?? [0, 0];
    sums.set(name, [sum + weights[i], count + 1]);
  });
  return new Map([...sums].map(([name, [sum, count]]) => [name, sum / count]));
}

/** The share of a range that beats your hand at this moment. Needs a flop. */
export function aheadOf(view: PlayerView, { weights }: AssumedRange): number {
  const mine = evaluate([...view.hole, ...view.board]);
  const ahead = HANDS.reduce(
    (sum, hand, i) => sum + (weights[i] > 0 && evaluate([...hand, ...view.board]) > mine ? weights[i] : 0),
    0,
  );
  return ahead / total(weights);
}
