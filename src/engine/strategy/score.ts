// Your trainer score across the session: how many decisions and bets were
// right, and which mistakes you make most.
import type { HandReview } from './review';

export interface TrainerScore {
  decisions: number;
  correctDecisions: number;
  /** Bets judged (only hands where the count was on). */
  bets: number;
  correctBets: number;
  /** How often each mistake happened, by label (e.g. "Hit 12 vs 4 (should Stand)"). */
  mistakes: Record<string, number>;
}

export const EMPTY_SCORE: TrainerScore = { decisions: 0, correctDecisions: 0, bets: 0, correctBets: 0, mistakes: {} };

/** The score after adding one hand's review. */
export function addToScore(score: TrainerScore, review: HandReview): TrainerScore {
  const mistakes = { ...score.mistakes };
  for (const line of [...review.mistakes, ...review.countPlays]) {
    if (line.mistake) mistakes[line.mistake] = (mistakes[line.mistake] ?? 0) + 1;
  }
  const judged = review.bet.judged && review.bet.check;
  return {
    decisions: score.decisions + review.decisions,
    correctDecisions: score.correctDecisions + review.correctDecisions,
    bets: score.bets + (judged ? 1 : 0),
    correctBets: score.correctBets + (judged && review.bet.check!.verdict === 'right' ? 1 : 0),
    mistakes,
  };
}

/** Whole-number percentage, or null when there's nothing to score yet. */
export function percentCorrect(correct: number, total: number): number | null {
  return total === 0 ? null : Math.round((correct / total) * 100);
}

/** Your most common mistakes, most frequent first. */
export function topMistakes(score: TrainerScore, limit = 5): { label: string; count: number }[] {
  return Object.entries(score.mistakes)
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, limit);
}
