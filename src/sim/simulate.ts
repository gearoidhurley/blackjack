// The house-edge simulator: plays a great many hands with the real game
// engine, the way you've set up your strategy, and adds up the results.
//
// All amounts are in betting units (1 = one minimum bet). One "hand" is one
// round you have money on; splits and doubles are part of that round's result.
import {
  BlackjackGame,
  DEFAULT_RULES,
  handValue,
  hiLoValue,
  recommendedUnits,
  seededRng,
  strategyValue,
  valuesFor,
  wholeTrueCount,
  type CardValue,
  type ChartCell,
  type InsurancePlay,
  type Play,
  type PlayValues,
  type Rules,
  type StrategyChart,
  type TableRules,
} from '../engine';
import {
  basicStrategy,
  countPlaysFor,
  effectiveChart,
  RAMP_COUNTS,
  UP_CARDS,
  cellKey,
  type BetPlan,
  type CountPlay,
  type PlayerStrategy,
  type RowKind,
} from './strategy';

/** Rules the simulator needs: the table rules plus penetration. */
export type SimRules = TableRules & { penetration: number };

/** One of your habitual mistakes, for "play like me". */
export interface MistakeHabit {
  /** Situation key: "hard 12 v 4", "soft 18 v 9", "pair 8 v 10", or "insurance". */
  situation: string;
  /** What you should do there. */
  should: Play | InsurancePlay;
  /** What you do instead. */
  did: Play | InsurancePlay;
  /** How often you do it when the situation comes up (0-1). */
  rate: number;
}

export interface SimConfig {
  rules: SimRules;
  /** Hands to play (rounds with money on). */
  hands: number;
  seed: number;
  strategy: PlayerStrategy;
  /** "flat": 1 unit every hand, chart only. "count": count plays, insurance by count, and the bet plan. */
  mode: 'flat' | 'count';
  /** Largest bet in units for the formula ramp (Settings' spread). */
  maxUnits: number;
  /** Mistakes to make on purpose ("play like me"). */
  habits?: readonly MistakeHabit[];
  /** Count every decision by situation (for "play like me" rates). */
  countSituations?: boolean;
  /** Keep each shoe's net result (for comparing two runs shoe by shoe). */
  trackShoes?: boolean;
  /** Also work out what each chart change costs, against this chart (basic strategy). */
  compareChart?: StrategyChart;
  /** Keep every hand's result, shoe by shoe (for drawing possible sessions). */
  collectPool?: boolean;
}

/** Hands kept for the sessions at most (more would only use memory: that's about 90,000 shoes to pick from). */
export const POOL_LIMIT = 5_000_000;

/** Every hand's result (units), and where each shoe starts, in the order they were played. */
export interface HandPool {
  results: Float32Array;
  /** Index into `results` of each shoe's first hand. */
  shoeStarts: Uint32Array;
}

export interface Histogram {
  /** Left edge of the first bar (units). */
  start: number;
  width: number;
  counts: number[];
}

export interface SimResult {
  hands: number;
  /** Rounds watched without betting (sitting out at low counts). */
  roundsSatOut: number;
  /** Total of the first bets of each hand (units). */
  totalBet: number;
  /** Net win (+) or loss (−), units. */
  net: number;
  /** Player edge: net ÷ total first bets. Negative = house edge. */
  edge: number;
  /** ±, for a 95% range around the edge. */
  edgeMargin95: number;
  /** Average result per hand and its standard deviation (units). */
  evPerHand: number;
  sdPerHand: number;
  averageBet: number;
  /** Results of each block of 100 hands. */
  histogram: Histogram;
  /** Share of 100-hand blocks that ended down. */
  blocksDown: number;
  /** Decisions made, by situation key + play ("hard 12 v 4|stand"), when asked for. */
  situations?: Record<string, number>;
  decisions: number;
  insuranceDecisions: number;
  /** Net result of each shoe (units), when asked for. */
  shoeNets?: number[];
  /** Cost (units, summed) of each chart cell that differs from compareChart, and how often it came up. */
  cellCosts?: Record<string, { times: number; cost: number }>;
  /** Every hand's result, when asked for. */
  pool?: HandPool;
}

/** Rules for the engine. Bets in units: minimum 1, effectively no maximum, and a bankroll that never runs out. */
function engineRules(rules: SimRules): Partial<Rules> {
  return {
    ...DEFAULT_RULES,
    ...rules,
    minBet: 1,
    maxBet: 1e9,
    offerInsurance: true,
  };
}

/** What a chart cell means right now, given what the table allows. */
export function resolveCell(cell: ChartCell, canDouble: boolean, canSplit: boolean, canSurrender: boolean): Play | null {
  switch (cell) {
    case 'H':
      return 'hit';
    case 'S':
      return 'stand';
    case 'D':
      return canDouble ? 'double' : 'hit';
    case 'Ds':
      return canDouble ? 'double' : 'stand';
    case 'P':
      return canSplit ? 'split' : null; // not allowed: use the hand's total instead
    case 'Rh':
      return canSurrender ? 'surrender' : 'hit';
    case 'Rs':
      return canSurrender ? 'surrender' : 'stand';
    case 'Rp':
      return canSurrender ? 'surrender' : canSplit ? 'split' : null;
  }
}

interface HandNow {
  values: CardValue[];
  total: number;
  soft: boolean;
  /** A pair you may split right now. */
  pair: CardValue | null;
  up: CardValue;
  canDouble: boolean;
  canSplit: boolean;
  canSurrender: boolean;
}

/** The chart cell (and its key) for a hand. Off-chart totals: hard 4 or less hit, soft 12 hits, 21 stands. */
function cellFor(chart: StrategyChart, h: HandNow, usePair: boolean): { key: string | null; cell: ChartCell } {
  const col = UP_CARDS.indexOf(h.up);
  let kind: RowKind;
  let row: number;
  if (usePair && h.pair !== null) {
    kind = 'pair';
    row = h.pair;
    return { key: cellKey(kind, row, h.up), cell: chart.pairs[row][col] };
  }
  if (h.total >= 21) return { key: null, cell: 'S' };
  if (h.soft) {
    if (h.total < 13) return { key: null, cell: 'H' };
    kind = 'soft';
    row = h.total;
    return { key: cellKey(kind, row, h.up), cell: chart.soft[row][col] };
  }
  if (h.total < 5) return { key: null, cell: 'H' };
  return {
    key: cellKey('hard', h.total, h.up),
    cell: chart.hard[h.total][col],
  };
}

/** The chart's play for a hand. */
export function chartPlay(chart: StrategyChart, h: HandNow): { key: string | null; play: Play } {
  const first = cellFor(chart, h, true);
  const play = resolveCell(first.cell, h.canDouble, h.canSplit, h.canSurrender);
  if (play) return { key: first.key, play };
  // A split that isn't allowed (or a pair row asking to split): play the total instead.
  const second = cellFor(chart, h, false);
  return {
    key: second.key,
    play: resolveCell(second.cell, h.canDouble, false, h.canSurrender) ?? 'hit',
  };
}

function legal(play: Play | InsurancePlay | 'chart', h: HandNow): boolean {
  switch (play) {
    case 'double':
      return h.canDouble;
    case 'split':
      return h.canSplit;
    case 'surrender':
      return h.canSurrender;
    case 'hit':
    case 'stand':
      return true;
    default:
      return false;
  }
}

/** The count play for this hand, if one of yours covers it. */
function countPlayFor(plays: readonly CountPlay[], h: HandNow, chartSays: Play, tc: number): Play | null {
  for (const p of plays) {
    if (!p.enabled || p.up !== h.up) continue;
    const hand = p.hand;
    if (hand.kind === 'insurance') continue;
    if (hand.kind === 'pair') {
      if (h.pair !== hand.value || !h.canSplit) continue;
    } else {
      if (hand.kind === 'hard' && (h.soft || h.total !== hand.total)) continue;
      if (hand.kind === 'soft' && (!h.soft || h.total !== hand.total)) continue;
      // 8,8 vs 10 that your chart splits isn't "16 vs 10".
      if (chartSays === 'split') continue;
    }
    const play = tc >= p.index ? p.atOrAbove : p.below;
    if (play === 'chart') return null;
    if (!legal(play, h)) continue;
    return play as Play;
  }
  return null;
}

/** Units to bet at this true count, or 0 to sit the round out. */
export function unitsToBet(plan: BetPlan, tc: number, maxUnits: number): number {
  const whole = wholeTrueCount(tc);
  if (plan.sitOutBelow !== null && whole < plan.sitOutBelow) return 0;
  if (plan.kind === 'formula') return recommendedUnits(tc, maxUnits);
  const i = Math.max(0, Math.min(RAMP_COUNTS.length - 1, whole - RAMP_COUNTS[0]));
  return Math.max(1, plan.units[i] ?? 1);
}

const situationKey = (h: HandNow) =>
  h.pair !== null && h.canSplit ? cellKey('pair', h.pair, h.up) : `${h.soft ? 'soft' : 'hard'} ${h.total} v ${h.up}`;

const EV_OF: Record<Play, (v: PlayValues) => number> = {
  hit: (v) => v.hit,
  stand: (v) => v.stand,
  double: (v) => v.double,
  split: (v) => v.split ?? -Infinity,
  surrender: (v) => v.surrender ?? -Infinity,
};

/** Called now and then with the share done (0-1). Return false to stop early. */
export type Progress = (done: number) => boolean | void;

export function simulate(config: SimConfig, onProgress?: Progress): SimResult {
  const { rules, hands, mode, maxUnits } = config;
  // Every shoe is shuffled from its own seed (the run's seed + the shoe's number). Two runs with
  // the same seed but different rules then start each shoe with exactly the same cards, even if
  // they used different numbers of cards before, so comparisons share far more of their luck.
  let shoeNumber = 0;
  let shuffler = seededRng(shoeSeed(config.seed, shoeNumber));
  const rng = () => shuffler();
  const game = new BlackjackGame({
    rules: engineRules(rules),
    rng,
    bankroll: 1e9,
  }); // never runs out, and small enough to keep payouts like 1.2 exact
  const chart = effectiveChart(rules, config.strategy.chart);
  const basicChart = effectiveChart(rules, {});
  const counting = mode === 'count';
  const plays = counting ? countPlaysFor(rules, config.strategy) : [];
  const insurancePlay = plays.find((p) => p.enabled && p.hand.kind === 'insurance');
  // The count plays perfect play would use (for working out what each chart change costs).
  const comparePlays = counting && config.compareChart ? countPlaysFor(rules, basicStrategy()) : [];
  const habits = new Map<string, MistakeHabit[]>();
  for (const habit of config.habits ?? []) {
    habits.set(habit.situation, [...(habits.get(habit.situation) ?? []), habit]);
  }
  // Mistakes are drawn from their own random numbers, so the cards dealt stay the same as without them.
  const mistakeRng = seededRng(config.seed ^ 0x5bd1e995);

  // Hi-Lo running count of the cards seen, kept as we go.
  let runningCount = 0;
  let counted = 0;
  let shuffles = game.shoe.shuffleCount;
  const updateCount = () => {
    if (game.shoe.shuffleCount !== shuffles) {
      shuffles = game.shoe.shuffleCount;
      runningCount = 0;
      counted = 0;
    }
    for (const card of game.shoe.dealtSince(counted)) runningCount += hiLoValue(card);
    counted = game.shoe.cardsDealt;
  };
  /** True count as the player sees it (the face-down card isn't counted yet). */
  const seenTrueCount = () => {
    updateCount();
    let rc = runningCount;
    if (game.dealerCards.length === 2 && !game.holeCardRevealed) rc -= hiLoValue(game.dealerCards[1]);
    const decks = game.shoe.cardsRemaining / 52;
    return decks > 0 ? rc / decks : 0;
  };

  const situations: Record<string, number> = {};
  const cellCosts: Record<string, { times: number; cost: number }> = {};
  let decisions = 0;
  let insuranceDecisions = 0;

  const habitPlay = (situation: string, should: Play | InsurancePlay): Play | InsurancePlay | null => {
    const list = habits.get(situation);
    if (!list) return null;
    for (const habit of list) {
      if (habit.should === should && mistakeRng() < habit.rate) return habit.did;
    }
    return null;
  };

  const decide = (live: boolean): Play => {
    const hand = game.activeHand!;
    const values = hand.cards.map((c) => strategyValue(c.rank));
    const { total, soft } = handValue(hand.cards);
    const canSplit = game.splitAllowedByRules();
    const h: HandNow = {
      values,
      total,
      soft,
      pair: values.length === 2 && values[0] === values[1] ? values[0] : null,
      up: strategyValue(game.dealerUpCard!.rank),
      canDouble: game.doubleAllowedByRules(),
      canSplit,
      canSurrender: game.canSurrender(),
    };
    if (!live) return chartPlay(basicChart, h).play;
    const fromChart = chartPlay(chart, h);
    let play = fromChart.play;
    const tc = counting ? seenTrueCount() : 0;
    const countPlay = counting && plays.length > 0 ? countPlayFor(plays, h, play, tc) : null;
    if (countPlay) play = countPlay;

    decisions++;
    const situation = situationKey(h);
    if (config.countSituations) {
      const k = `${situation}|${play}`;
      situations[k] = (situations[k] ?? 0) + 1;
    }
    const mistake = habitPlay(situation, play);
    if (mistake && legal(mistake, h)) play = mistake as Play;

    // A chart change only counts when the chart decided the hand for both strategies (no count play stepped in).
    if (config.compareChart && fromChart.key && !countPlay) {
      const basic = chartPlay(config.compareChart, h).play;
      const basicCountPlay = comparePlays.length > 0 ? countPlayFor(comparePlays, h, basic, tc) : null;
      if (basic !== fromChart.play && !basicCountPlay) {
        const v = valuesFor(rules, { cards: values, up: h.up });
        const entry = (cellCosts[fromChart.key] ??= { times: 0, cost: 0 });
        entry.times++;
        entry.cost += (EV_OF[basic](v) - EV_OF[fromChart.play](v)) * hand.bet;
      }
    }
    return play;
  };

  const shoeNets: number[] = [];
  let shoeNet = 0;
  const poolResults = config.collectPool ? new Float32Array(Math.min(hands, POOL_LIMIT)) : null;
  const shoeStarts: number[] = [0];
  const blockSize = 100;
  const blocks: number[] = [];
  let block = 0;
  let played = 0;
  let satOut = 0;
  let totalBet = 0;
  let net = 0;
  let sumSq = 0;
  const reportEvery = Math.max(1000, Math.floor(hands / 200));
  const maxRounds = hands * 50; // safety net if you sit out almost every round

  for (let round = 0; played < hands && round < maxRounds; round++) {
    if (game.shoe.cutCardReached) {
      shuffler = seededRng(shoeSeed(config.seed, ++shoeNumber));
      shoeNets.push(shoeNet);
      shoeNet = 0;
      if (shoeStarts.at(-1) !== played) shoeStarts.push(played);
    }
    game.shuffleIfDue();
    let units = 1;
    if (counting) units = unitsToBet(config.strategy.betting, seenTrueCount(), maxUnits);
    const live = units > 0;
    // Sitting out: the round is still dealt (to the rest of the table), you just watch and count.
    game.startRound(live ? units : 1);
    const before = game.bankrollBeforeRound;

    if (game.phase === 'insurance') {
      let take = false;
      if (live) {
        insuranceDecisions++;
        take = counting && insurancePlay !== undefined && wholeTrueCount(seenTrueCount()) >= insurancePlay.index;
        const habit = habitPlay('insurance', take ? 'insurance' : 'no-insurance');
        if (habit) take = habit === 'insurance';
      }
      game.resolveInsurance(take && game.canTakeInsurance());
    }
    while (game.phase === 'playerTurn') {
      const play = decide(live);
      if (play === 'hit') game.hit();
      else if (play === 'stand') game.stand();
      else if (play === 'double') game.double();
      else if (play === 'split') game.split();
      else game.surrender();
    }

    if (!live) {
      satOut++;
      continue;
    }
    const result = game.bankroll - before;
    if (poolResults && played < POOL_LIMIT) poolResults[played] = result;
    played++;
    totalBet += units;
    net += result;
    shoeNet += result;
    sumSq += result * result;
    block += result;
    if (played % blockSize === 0) {
      blocks.push(block);
      block = 0;
    }
    if (onProgress && played % reportEvery === 0 && onProgress(played / hands) === false) break;
  }

  const evPerHand = played > 0 ? net / played : 0;
  const variance = played > 1 ? sumSq / played - evPerHand * evPerHand : 0;
  const sdPerHand = Math.sqrt(Math.max(0, variance));
  return {
    hands: played,
    roundsSatOut: satOut,
    totalBet,
    net,
    edge: totalBet > 0 ? net / totalBet : 0,
    edgeMargin95: totalBet > 0 ? (1.96 * sdPerHand * Math.sqrt(played)) / totalBet : 0,
    evPerHand,
    sdPerHand,
    averageBet: played > 0 ? totalBet / played : 0,
    histogram: histogramOf(blocks),
    blocksDown: blocks.length > 0 ? blocks.filter((b) => b < 0).length / blocks.length : 0,
    situations: config.countSituations ? situations : undefined,
    decisions,
    insuranceDecisions,
    cellCosts: config.compareChart ? cellCosts : undefined,
    shoeNets: config.trackShoes ? [...shoeNets, shoeNet] : undefined,
    pool: poolResults
      ? {
          results: poolResults.subarray(0, played).slice(),
          shoeStarts: Uint32Array.from(shoeStarts.filter((i) => i < Math.min(played, POOL_LIMIT))),
        }
      : undefined,
  };
}

/**
 * 95% range for the difference in edge between two runs with the same seed,
 * from their shoe-by-shoe differences (their shoes line up, so most of the
 * luck cancels). Null without shoe results.
 */
export function pairedMargin95(a: SimResult, b: SimResult): number | null {
  if (!a.shoeNets || !b.shoeNets) return null;
  const n = Math.min(a.shoeNets.length, b.shoeNets.length);
  if (n < 2) return null;
  let sum = 0;
  let sumSq = 0;
  for (let i = 0; i < n; i++) {
    const d = a.shoeNets[i] - b.shoeNets[i];
    sum += d;
    sumSq += d * d;
  }
  const mean = sum / n;
  const variance = (sumSq - n * mean * mean) / (n - 1);
  const bet = (a.totalBet + b.totalBet) / 2;
  return (1.96 * Math.sqrt(n * Math.max(0, variance))) / bet;
}

/** The seed for one shoe of a run. */
export const shoeSeed = (seed: number, shoe: number) => (seed ^ Math.imul(shoe + 1, 0x9e3779b1)) >>> 0;

/** Bars for the 100-hand results: about 30 bars between the 0.5th and 99.5th percentiles. */
export function histogramOf(values: readonly number[], bars = 30): Histogram {
  if (values.length === 0) return { start: 0, width: 1, counts: [] };
  const sorted = [...values].sort((a, b) => a - b);
  const lo = sorted[Math.floor(sorted.length * 0.005)];
  const hi = sorted[Math.ceil(sorted.length * 0.995) - 1];
  const width = Math.max(1, Math.ceil((hi - lo) / bars));
  const start = Math.floor(lo / width) * width;
  const n = Math.max(1, Math.ceil((hi - start + 1) / width));
  const counts = new Array<number>(n).fill(0);
  for (const v of values) counts[Math.max(0, Math.min(n - 1, Math.floor((v - start) / width)))]++;
  return { start, width, counts };
}

/** Perfect basic strategy for a quick comparison. */
export const perfectBasic = basicStrategy;
