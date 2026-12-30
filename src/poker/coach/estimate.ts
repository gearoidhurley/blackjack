// Estimates what each action is worth, by dealing out the hand many times
// against the ranges the coach assumes. All amounts are in chips.
import { HANDS } from '../bots/handStrength';
import type { Card } from '../engine/cards';
import { seededRng } from '../engine/deck';
import { evaluate } from '../engine/evaluator';
import type { PlayerView } from '../engine/view';
import { habitsOf, type Types } from './playerTypes';
import { assumedRange, type AssumedRange } from './range';

const SAMPLES = 5_000;
/** Someone who has bet likes their hand, so even a cautious player calls a raise this much more often. */
const AFTER_BETTING = 1.3;
/** Chance that each player still to act before the flop wakes up with a strong hand. */
const WAKES_UP = 0.07;

export interface Estimate {
  /** Before the flop, the low and high guess at how much of its equity a weak hand really gets here. */
  playsOn: [low: number, high: number];
  ranges: AssumedRange[];
  /** Your share of the pot if nobody bets again. */
  equity: number;
  /** What a bet or raise to this total is worth, compared with folding. */
  raise: (to: number) => {
    value: number;
    /** Chance that everyone folds. */ folds: number;
    /** Your equity when called. */ called: number;
  };
}

export function estimate(view: PlayerView, types: Types): Estimate {
  const opponents = view.players.flatMap((p, i) => (i !== view.seat && inHand(view, i) ? [{ ...p, seat: i }] : []));
  const ranges = opponents.map((p) => assumedRange(view, p.seat, types));
  const raiser = view.log.findLast((entry) => entry.action.type === 'raise' && entry.seat !== view.seat)?.seat ?? -1;
  const { playsOn } = habitsOf(types, raiser);
  // The same spot always gets the same cards, so its grade never changes.
  const rng = seededRng([...view.hole, ...view.board, view.pot].reduce((seed, n) => (seed * 53 + n + 1) % 2_147_483_647, 7));

  const pickers = ranges.map(({ weights }) => {
    const sums = new Float64Array(weights.length);
    let sum = 0;
    weights.forEach((w, i) => (sums[i] = sum += w));
    return () => {
      const target = rng() * sum;
      let [low, high] = [0, sums.length - 1];
      while (low < high) {
        const middle = (low + high) >> 1;
        if (sums[middle] > target) high = middle;
        else low = middle + 1;
      }
      return low;
    };
  });

  const n = opponents.length;
  const mine = new Int32Array(SAMPLES);
  const theirs = new Int32Array(SAMPLES * n);
  const places = new Float64Array(SAMPLES * n);
  const used = new Uint8Array(52);
  const seven: Card[] = [...view.hole, ...view.board, 0, 0, 0, 0, 0].slice(0, 7);
  const first = 2 + view.board.length;
  for (let s = 0; s < SAMPLES; s++) {
    let picked: number[];
    let tries = 0;
    do {
      used.fill(0);
      for (const card of view.hole) used[card] = 1;
      for (const card of view.board) used[card] = 1;
      picked = pickers.map((pick) => pick());
    } while (!picked.every((i) => take(used, HANDS[i])) && ++tries < 200);
    for (let place = first; place < 7; place++) {
      let card: Card;
      do card = Math.floor(rng() * 52);
      while (used[card]);
      used[card] = 1;
      seven[place] = card;
    }
    [seven[0], seven[1]] = view.hole;
    mine[s] = evaluate(seven);
    picked.forEach((hand, i) => {
      [seven[0], seven[1]] = HANDS[hand];
      theirs[s * n + i] = evaluate(seven);
      places[s * n + i] = ranges[i].place[hand];
    });
  }

  /** Your share of the pot in one sample, against the opponents who are still in. */
  const share = (s: number, stays: (i: number) => boolean) => {
    let ties = 1;
    for (let i = 0; i < n; i++) {
      if (!stays(i)) continue;
      const other = theirs[s * n + i];
      if (other > mine[s]) return 0;
      if (other === mine[s]) ties++;
    }
    return 1 / ties;
  };

  let equity = 0;
  for (let s = 0; s < SAMPLES; s++) equity += share(s, () => true) / SAMPLES;

  const raise = (to: number) => {
    const add = to - view.players[view.seat].streetBet;
    const extra = opponents.map((p) => Math.max(0, Math.min(p.stack, to - p.streetBet)));
    const enough = view.pot / (view.pot + add);
    const calls = opponents.map((p, i) => {
      const { callsBets, call } = habitsOf(types, p.seat);
      if (view.street !== 'preflop')
        return p.streetBet > 0 ? enough * Math.max(1, callsBets) * AFTER_BETTING : enough * callsBets;
      // Before the flop: how much of the range they got here with also calls the next raise.
      const raises = view.log.filter((entry) => entry.action.type === 'raise').length;
      return Math.max(0.25, call[raises > 0 ? 2 : 1][1] / ranges[i].preflopShare);
    });
    let [value, folds, calledShare] = [0, 0, 0];
    for (let s = 0; s < SAMPLES; s++) {
      // Someone who is already all-in can't fold.
      const stays = (i: number) => extra[i] === 0 || places[s * n + i] < calls[i];
      let [callers, matched] = [0, 0];
      for (let i = 0; i < n; i++)
        if (stays(i)) {
          callers++;
          matched += extra[i];
        }
      if (callers === 0) {
        folds++;
        value += view.pot;
        continue;
      }
      const won = share(s, stays);
      calledShare += won;
      value += won * (view.pot + add + matched) - add;
    }
    if (view.street === 'preflop') {
      const waiting = view.players.filter((p, i) => i !== view.seat && p.status === 'active' && !inHand(view, i)).length;
      const called = folds === SAMPLES ? 0 : calledShare / (SAMPLES - folds);
      const nobody = (folds / SAMPLES) * (1 - WAKES_UP) ** waiting;
      // A weak hand often has to fold later, so it gets less than its equity.
      const kept = called < 0.5 ? called * playsOn[0] : called;
      const callValue = kept * (view.pot + add + Math.max(...extra)) - add;
      return { value: nobody * view.pot + (1 - nobody) * callValue, folds: nobody, called };
    }
    return { value: value / SAMPLES, folds: folds / SAMPLES, called: folds === SAMPLES ? 0 : calledShare / (SAMPLES - folds) };
  };
  return { playsOn, ranges, equity, raise };
}

function take(used: Uint8Array, [a, b]: readonly Card[]): boolean {
  if (used[a] || used[b]) return false;
  used[a] = used[b] = 1;
  return true;
}

/** Before the flop, players who haven't acted yet don't count: nothing is known about them. */
function inHand(view: PlayerView, seat: number): boolean {
  const { status, streetBet } = view.players[seat];
  if (status !== 'active' && status !== 'all-in') return false;
  if (view.street !== 'preflop') return true;
  return streetBet === view.currentBet || view.log.some((entry) => entry.seat === seat);
}
