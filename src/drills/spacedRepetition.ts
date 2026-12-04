// Spaced repetition for flashcards (a simple Leitner system).
//
// Every card sits in a "box" from 0 to 5. A right answer moves it up one box,
// a wrong answer sends it back to box 0. Cards are then picked at random,
// weighted by box: a card in box 0 (just got wrong) is 32 times as likely
// to come up as one in box 5 (known well). Cards you haven't seen yet sit in
// between, so new cards keep appearing. The same card never comes up twice
// in a row.
import type { Rng } from '../engine';

export const TOP_BOX = 5;

export interface CardStat {
  box: number;
  seen: number;
  correct: number;
}

export const NEW_CARD: CardStat = { box: 0, seen: 0, correct: 0 };

/** How likely a card is to be picked, relative to the others. */
export function weightOf(stat: CardStat | undefined): number {
  if (!stat || stat.seen === 0) return 8;
  return 2 ** (TOP_BOX - stat.box);
}

/** Pick the next card. `previous` (the card just shown) is skipped unless it's the only one. */
export function pickNext(ids: readonly string[], stats: Readonly<Record<string, CardStat>>, rng: Rng, previous?: string): string {
  if (ids.length === 0) throw new Error('No cards to pick from');
  const pool = ids.length > 1 ? ids.filter((id) => id !== previous) : ids;
  const weights = pool.map((id) => weightOf(stats[id]));
  let r = rng() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < pool.length; i++) {
    r -= weights[i];
    if (r < 0) return pool[i];
  }
  return pool[pool.length - 1];
}

/** A card's record after an answer. */
export function afterAnswer(stat: CardStat | undefined, correct: boolean): CardStat {
  const s = stat ?? NEW_CARD;
  return {
    box: correct ? Math.min(TOP_BOX, s.box + 1) : 0,
    seen: s.seen + 1,
    correct: s.correct + (correct ? 1 : 0),
  };
}

/** Accuracy as a fraction (0-1), or null if never seen. */
export function accuracy(stat: CardStat | undefined): number | null {
  return stat && stat.seen > 0 ? stat.correct / stat.seen : null;
}
