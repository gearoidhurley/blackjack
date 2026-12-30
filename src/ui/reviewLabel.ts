import type { HandReview } from '../engine';

/** The hand review in two words, for the button that opens it. */
export function reviewLabel(review: Pick<HandReview, 'mistakes'>): string {
  const n = review.mistakes.length;
  return n === 0 ? 'Bet size' : n === 1 ? '1 mistake' : `${n} mistakes`;
}
