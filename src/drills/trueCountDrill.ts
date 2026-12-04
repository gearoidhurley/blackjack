// True count drill: "Running +7, 3.5 decks left: true count?"
//
// True count = running count ÷ decks left, rounded DOWN to a whole number
// (+2.9 → +2, −0.5 → −1), the same way the trainer uses it for count plays
// and bet sizing.
import { wholeTrueCount, type Rng } from '../engine';

export interface TrueCountQuestion {
  runningCount: number;
  decksLeft: number;
  answer: number;
  /** Four choices (for multiple choice), the answer among them. */
  choices: number[];
}

/** Decks left in half-deck steps, from half a deck up to the shoe size. */
export function trueCountQuestion(rng: Rng, shoeDecks = 6): TrueCountQuestion {
  const halves = 1 + Math.floor(rng() * (shoeDecks * 2 - 1)); // 0.5 .. shoeDecks - 0.5
  const decksLeft = halves / 2;
  let runningCount = 0;
  while (runningCount === 0) runningCount = Math.floor(rng() * 41) - 20; // -20..+20, not 0
  const answer = wholeTrueCount(runningCount / decksLeft);
  // Nearby wrong answers, so the choice really tests the sum.
  const offsets = shuffle([-2, -1, 1, 2], rng).slice(0, 3);
  const choices = shuffle([answer, ...offsets.map((o) => answer + o)], rng);
  return { runningCount, decksLeft, answer, choices };
}

function shuffle<T>(items: T[], rng: Rng): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Check a typed answer: a whole number, with or without a + sign. */
export function checkTyped(typed: string, answer: number): boolean {
  const t = typed.trim().replace('−', '-').replace(/^\+/, '');
  return /^-?\d+$/.test(t) && Number(t) === answer;
}

export const ROUND_LENGTH = 10;

export interface TrueCountStats {
  answered: number;
  correct: number;
  /** Fastest round of 10 with every answer right (ms), or null. */
  bestRoundMs: number | null;
}

export const NO_TRUE_COUNT_STATS: TrueCountStats = { answered: 0, correct: 0, bestRoundMs: null };

/** Add a finished round: `right` of ROUND_LENGTH correct, in `timeMs`. */
export function addRound(stats: TrueCountStats, right: number, timeMs: number): TrueCountStats {
  const perfect = right === ROUND_LENGTH;
  return {
    answered: stats.answered + ROUND_LENGTH,
    correct: stats.correct + right,
    bestRoundMs: perfect && (stats.bestRoundMs === null || timeMs < stats.bestRoundMs) ? timeMs : stats.bestRoundMs,
  };
}
