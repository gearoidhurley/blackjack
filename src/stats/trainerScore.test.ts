import { describe, expect, it } from 'vitest';
import { EMPTY_SCORE } from '../engine';
import { clearTrainerScore, loadTrainerScore, saveTrainerScore, TRAINER_SCORE_KEY } from './trainerScore';

function fakeStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
}

describe('trainer score storage', () => {
  const score = { decisions: 10, correctDecisions: 7, bets: 4, correctBets: 3, mistakes: { 'Hit 12 vs 4 (should Stand)': 2 } };

  it('round-trips (survives a refresh)', () => {
    const storage = fakeStorage();
    saveTrainerScore(score, storage);
    expect(loadTrainerScore(storage)).toEqual(score);
  });

  it('starts empty, and reset clears it', () => {
    const storage = fakeStorage();
    expect(loadTrainerScore(storage)).toEqual(EMPTY_SCORE);
    saveTrainerScore(score, storage);
    clearTrainerScore(storage);
    expect(loadTrainerScore(storage)).toEqual(EMPTY_SCORE);
  });

  it('ignores damaged data', () => {
    const bad = [
      '{nope',
      JSON.stringify({ ...score, decisions: -1 }),
      JSON.stringify({ ...score, correctDecisions: 11 }), // more right than made
      JSON.stringify({ ...score, bets: 'four' }),
    ];
    for (const text of bad) expect(loadTrainerScore(fakeStorage({ [TRAINER_SCORE_KEY]: text }))).toEqual(EMPTY_SCORE);
  });

  it('drops bad entries from the mistakes list only', () => {
    const storage = fakeStorage({
      [TRAINER_SCORE_KEY]: JSON.stringify({ ...score, mistakes: { good: 3, bad: 'x', zero: 0 } }),
    });
    expect(loadTrainerScore(storage).mistakes).toEqual({ good: 3 });
  });
});
