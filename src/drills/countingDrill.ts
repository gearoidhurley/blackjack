// Counting speed drill: cards flash one at a time, then you say the running
// count. A few cards are held back at random, so the answer isn't always 0
// (a full deck always counts back to 0 with Hi-Lo).
import { createDeck, hiLoCount, shuffleInPlace, type Card, type Rng } from '../engine';

export const DRILL_DECK_OPTIONS = [1, 2, 4, 6] as const;
export type DrillDecks = (typeof DRILL_DECK_OPTIONS)[number];

/** Cards shown per second choices, as milliseconds per card. */
export const SPEED_MIN_MS = 200;
export const SPEED_MAX_MS = 2000;

export interface CountingRun {
  cards: Card[];
  /** Hi-Lo running count of the cards shown. */
  answer: number;
}

/** Shuffle `decks` decks and hold back 3 to 12 cards. */
export function countingRun(decks: number, rng: Rng): CountingRun {
  const all: Card[] = [];
  for (let d = 0; d < decks; d++) all.push(...createDeck());
  shuffleInPlace(all, rng);
  const held = 3 + Math.floor(rng() * 10);
  const cards = all.slice(0, all.length - held);
  return { cards, answer: hiLoCount(cards) };
}

/** "Auto" flashes at a fixed speed; "tap" goes as fast as you tap (or press Space). */
export type CountingMode = 'auto' | 'tap';

export interface CountingResult {
  decks: number;
  mode: CountingMode;
  correct: boolean;
  /** Time from the first card to the last (ms). */
  timeMs: number;
  msPerCard: number;
  at: number;
}

/** Personal bests: for each mode and number of decks, the fastest right answer. */
export type CountingBests = Record<string, CountingResult>;

export const bestKey = (mode: CountingMode, decks: number) => `${mode}:${decks}`;

/** Is this a new personal best? Only right answers count; faster per card is better. */
export function isNewBest(bests: CountingBests, result: CountingResult): boolean {
  if (!result.correct) return false;
  const old = bests[bestKey(result.mode, result.decks)];
  return !old || result.msPerCard < old.msPerCard;
}

export function withResult(bests: CountingBests, result: CountingResult): CountingBests {
  return isNewBest(bests, result) ? { ...bests, [bestKey(result.mode, result.decks)]: result } : bests;
}
