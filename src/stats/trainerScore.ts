// Saving the trainer's session score in the browser, checked carefully on load.
import { EMPTY_SCORE, type TrainerScore } from '../engine';
import { browserStorage, readJsonObject, removeKey, writeJson, type ReadStorage, type WriteStorage } from '../storage';

export const TRAINER_SCORE_KEY = 'blackjack.trainer.v1';

const count = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;

export function loadTrainerScore(storage: ReadStorage | undefined = browserStorage()): TrainerScore {
  const data = readJsonObject(TRAINER_SCORE_KEY, storage);
  if (!data) return EMPTY_SCORE;
  const { decisions, correctDecisions, bets, correctBets, mistakes } = data;
  if (![decisions, correctDecisions, bets, correctBets].every(count)) return EMPTY_SCORE;
  if ((correctDecisions as number) > (decisions as number) || (correctBets as number) > (bets as number)) return EMPTY_SCORE;
  const cleanMistakes: Record<string, number> = {};
  if (mistakes && typeof mistakes === 'object' && !Array.isArray(mistakes)) {
    for (const [label, n] of Object.entries(mistakes)) if (count(n) && n > 0) cleanMistakes[label] = n;
  }
  return {
    decisions: decisions as number,
    correctDecisions: correctDecisions as number,
    bets: bets as number,
    correctBets: correctBets as number,
    mistakes: cleanMistakes,
  };
}

export function saveTrainerScore(score: TrainerScore, storage: WriteStorage | undefined = browserStorage()): void {
  writeJson(TRAINER_SCORE_KEY, score, storage);
}

export function clearTrainerScore(storage: WriteStorage | undefined = browserStorage()): void {
  removeKey(TRAINER_SCORE_KEY, storage);
}
