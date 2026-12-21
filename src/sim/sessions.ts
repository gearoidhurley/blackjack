// Possible sessions ("Monte Carlo"): many runs of your bankroll, hand by hand,
// to show the range of what can happen, not just the average.
//
// Each session is built from real shoes of a simulation: whole shoes picked at
// random, played one after another. Keeping shoes whole keeps what happens
// inside a shoe (the count rising, bets going up with it) exactly as it was
// simulated, with the same rules, strategy and bets. Shoes are independent of
// each other, so stringing random ones together is a fair session.
import { seededRng } from '../engine';
import type { HandPool } from './simulate';

export interface SessionOptions {
  /** Sessions to play (the band, median and summary come from all of them). */
  sessions: number;
  /** How many of them to draw (the first ones). */
  drawn: number;
  /** Hands in each session. */
  length: number;
  /** Starting bankroll, in units. */
  bankroll: number;
  /** Points along each line (more = smoother, slower to draw). */
  points: number;
  seed: number;
  /**
   * Resize bets as the bankroll changes: one unit is always this share of it
   * (Kelly betting). A session then counts as broke once 95% of it is gone.
   */
  betShare?: number;
}

/** With resized bets, a session is over when this share of the start is left. */
export const NEARLY_BROKE = 0.05;

export interface SessionSummary {
  /** Shares (0-1) of sessions that finished up, finished down (but not broke), and went broke. */
  up: number;
  down: number;
  broke: number;
  /** Biggest fall from a high point to a later low, in units: average and worst. */
  averageDrawdown: number;
  worstDrawdown: number;
}

export interface SessionPaths {
  length: number;
  bankroll: number;
  /** Average result per hand of the shoes the sessions are built from (units). */
  evPerHand: number;
  /** Hands played at each point along the lines. */
  hands: number[];
  /** Bankroll at each point for the drawn sessions: one array per session, NaN after it went broke. */
  drawn: Float32Array[];
  /** Per drawn session: final bankroll, lowest point, biggest drawdown, and the hand it went broke on (or null). */
  details: { final: number; lowest: number; drawdown: number; brokeAt: number | null }[];
  /** Across all sessions, at each point: middle value and the 5th / 95th percentiles (broke = 0). */
  median: number[];
  p5: number[];
  p95: number[];
  summary: SessionSummary;
}

/** The value `q` (0-1) of the way through sorted numbers. */
export function percentile(sorted: ArrayLike<number>, q: number): number {
  const n = sorted.length;
  if (n === 0) return NaN;
  const pos = (n - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.min(n - 1, lo + 1);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

/** The average result per hand in a pool. */
export function poolMean(pool: HandPool): number {
  let sum = 0;
  for (let i = 0; i < pool.results.length; i++) sum += pool.results[i];
  return pool.results.length > 0 ? sum / pool.results.length : 0;
}

/** Hands played at each of `points` steps along a session of `length` hands (0 first, `length` last). */
export function checkpoints(length: number, points: number): number[] {
  const steps = Math.max(1, Math.min(length, points - 1));
  return Array.from({ length: steps + 1 }, (_, i) => Math.round((i * length) / steps));
}

/**
 * Play `options.sessions` sessions from the pool's shoes. A session that hits
 * zero stops there (it stays at 0 for the band and median).
 */
export function playSessions(pool: HandPool, options: SessionOptions, onProgress?: (done: number) => void): SessionPaths {
  const { sessions, length, bankroll, betShare } = options;
  const floor = betShare === undefined ? 0 : bankroll * NEARLY_BROKE;
  const rng = seededRng(options.seed);
  const { results, shoeStarts } = pool;
  // Leave out the last shoe if it was cut short by the end of the simulation (unless it's the only one).
  const shoeCount = shoeStarts.length > 1 ? shoeStarts.length - 1 : 1;
  const shoeEnd = (s: number) => (s + 1 < shoeStarts.length ? shoeStarts[s + 1] : results.length);
  if (results.length === 0) throw new Error('No hands to build sessions from.');

  const hands = checkpoints(length, options.points);
  const P = hands.length;
  const drawnCount = Math.min(options.drawn, sessions);
  const all = new Float32Array(sessions * P); // bankroll at each point, broke = 0
  const drawn: Float32Array[] = [];
  const details: SessionPaths['details'] = [];
  let up = 0;
  let down = 0;
  let broke = 0;
  let sumDrawdown = 0;
  let worstDrawdown = 0;

  for (let k = 0; k < sessions; k++) {
    const line = k < drawnCount ? new Float32Array(P).fill(NaN) : null;
    let money = bankroll;
    let peak = bankroll;
    let lowest = bankroll;
    let drawdown = 0;
    let brokeAt: number | null = null;
    let next = 1; // next point to record
    all[k * P] = money;
    if (line) line[0] = money;
    let played = 0;
    // Shoe by shoe until the session is over or the bankroll is gone.
    while (played < length && brokeAt === null) {
      const s = Math.floor(rng() * shoeCount);
      const end = shoeEnd(s);
      for (let i = shoeStarts[s]; i < end && played < length; i++) {
        money += betShare === undefined ? results[i] : results[i] * betShare * money;
        played++;
        if (money > peak) peak = money;
        if (money < lowest) lowest = money;
        if (peak - money > drawdown) drawdown = peak - money;
        if (money <= floor) {
          money = 0;
          lowest = 0;
          drawdown = Math.max(drawdown, peak);
          brokeAt = played;
        }
        while (next < P && hands[next] <= played) {
          all[k * P + next] = money;
          if (line) line[next] = money;
          next++;
        }
        if (brokeAt !== null) break;
      }
    }
    // Broke: zero from here on for the band (the drawn line just stops).
    for (; next < P; next++) all[k * P + next] = 0;

    if (brokeAt !== null) broke++;
    else if (money > bankroll) up++;
    else down++;
    sumDrawdown += drawdown;
    worstDrawdown = Math.max(worstDrawdown, drawdown);
    if (line) {
      drawn.push(line);
      details.push({ final: money, lowest, drawdown, brokeAt });
    }
    if (onProgress && k % 50 === 49) onProgress((k + 1) / sessions);
  }

  const median: number[] = [];
  const p5: number[] = [];
  const p95: number[] = [];
  const column = new Float32Array(sessions);
  for (let i = 0; i < P; i++) {
    for (let k = 0; k < sessions; k++) column[k] = all[k * P + i];
    column.sort();
    median.push(percentile(column, 0.5));
    p5.push(percentile(column, 0.05));
    p95.push(percentile(column, 0.95));
  }

  return {
    length,
    bankroll,
    evPerHand: poolMean(pool),
    hands,
    drawn,
    details,
    median,
    p5,
    p95,
    summary: {
      up: up / sessions,
      down: down / sessions,
      broke: broke / sessions,
      averageDrawdown: sumDrawdown / sessions,
      worstDrawdown,
    },
  };
}

/** A pool from plain hand results, all in one shoe (or split into shoes of `shoeSize` hands). For tests and simple cases. */
export function poolOf(results: readonly number[], shoeSize = results.length): HandPool {
  const starts: number[] = [];
  for (let i = 0; i < results.length; i += Math.max(1, shoeSize)) starts.push(i);
  return { results: Float32Array.from(results), shoeStarts: Uint32Array.from(starts) };
}
