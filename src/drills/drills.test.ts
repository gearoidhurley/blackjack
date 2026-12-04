import { describe, expect, it } from 'vitest';
import { hiLoCount, RULE_PRESETS, seededRng, wholeTrueCount, type TableRules } from '../engine';
import { bestKey, countingRun, isNewBest, withResult, type CountingResult } from './countingDrill';
import { DRILLS_KEY, EMPTY_DRILL_STATS, loadDrillStats, saveDrillStats } from './drillStats';
import { basicCards, basicQuestion, deviationCards, deviationQuestion } from './flashcards';
import { afterAnswer, pickNext, TOP_BOX, weightOf, type CardStat } from './spacedRepetition';
import { addRound, checkTyped, NO_TRUE_COUNT_STATS, ROUND_LENGTH, trueCountQuestion } from './trueCountDrill';

const rules = (id: string): TableRules => RULE_PRESETS.find((p) => p.id === id)!.rules;

function fakeStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
}

describe('spaced repetition', () => {
  it('a right answer moves a card up a box; a wrong one sends it back to the start', () => {
    let s: CardStat | undefined;
    s = afterAnswer(s, true);
    s = afterAnswer(s, true);
    expect(s).toEqual({ box: 2, seen: 2, correct: 2 });
    s = afterAnswer(s, false);
    expect(s).toEqual({ box: 0, seen: 3, correct: 2 });
    for (let i = 0; i < 10; i++) s = afterAnswer(s, true);
    expect(s.box).toBe(TOP_BOX); // never past the top box
  });

  it('cards you get wrong come up far more often than ones you know', () => {
    // One card just got wrong, nine known well.
    const stats: Record<string, CardStat> = { wrong: { box: 0, seen: 3, correct: 1 } };
    for (let i = 0; i < 9; i++) stats[`known${i}`] = { box: 5, seen: 9, correct: 9 };
    const rng = seededRng(1);
    const picks: Record<string, number> = {};
    let previous: string | undefined;
    for (let i = 0; i < 5000; i++) {
      previous = pickNext(Object.keys(stats), stats, rng, previous);
      picks[previous] = (picks[previous] ?? 0) + 1;
    }
    const knownAverage = Object.keys(stats).filter((k) => k !== 'wrong').reduce((sum, k) => sum + (picks[k] ?? 0), 0) / 9;
    expect(picks.wrong).toBeGreaterThan(knownAverage * 5);
  });

  it('new cards sit between wrong and well-known cards', () => {
    expect(weightOf(undefined)).toBeLessThan(weightOf({ box: 0, seen: 1, correct: 0 }));
    expect(weightOf(undefined)).toBeGreaterThan(weightOf({ box: 5, seen: 5, correct: 5 }));
  });

  it('never shows the same card twice in a row, and the same seed gives the same order', () => {
    const ids = ['a', 'b', 'c', 'd'];
    const order = (seed: number) => {
      const rng = seededRng(seed);
      const out: string[] = [];
      for (let i = 0; i < 50; i++) out.push(pickNext(ids, {}, rng, out.at(-1)));
      return out;
    };
    const run = order(7);
    for (let i = 1; i < run.length; i++) expect(run[i]).not.toBe(run[i - 1]);
    expect(order(7)).toEqual(run);
  });
});

describe('count-play flashcards', () => {
  it('Illustrious 18 everywhere; the Fab 4 only at a table with surrender', () => {
    expect(deviationCards(rules('vegas-strip'))).toHaveLength(18);
    const ac = deviationCards(rules('atlantic-city')).map((c) => c.name);
    expect(ac).toHaveLength(22);
    expect(ac).toContain('14 vs 10 (surrender)');
  });

  it('no hole card: drops the double/split plays against a 10 or ace', () => {
    const names = deviationCards(rules('european')).map((c) => c.name);
    expect(names).not.toContain('10 vs 10');
    expect(names).toContain('16 vs 10');
  });

  it('the right answer follows the true count shown', () => {
    const rng = seededRng(3);
    const card = deviationCards(rules('vegas-strip')).find((c) => c.name === '16 vs 10')!;
    for (let i = 0; i < 30; i++) {
      const q = deviationQuestion(rules('vegas-strip'), card, rng);
      expect(q.answer).toBe(q.trueCount! >= 0 ? 'stand' : 'hit');
      expect(q.options).toContain(q.answer);
      expect(hiLoCount([]) + q.player.length).toBe(2);
    }
  });

  it('insurance cards offer take / no insurance', () => {
    const card = deviationCards(rules('vegas-strip')).find((c) => c.name === 'Insurance')!;
    const q = deviationQuestion(rules('vegas-strip'), card, seededRng(1));
    expect(q.options).toEqual(['insurance', 'no-insurance']);
    expect(q.dealerUp.rank).toBe('A');
  });
});

describe('basic-strategy flashcards', () => {
  it('covers hard 8-17, soft 13-20 and every pair against every dealer card', () => {
    expect(basicCards()).toHaveLength((10 + 8 + 10) * 10);
  });

  it('answers come from the chart for the active rules', () => {
    const find = (name: string) => basicCards().find((c) => c.name === name)!;
    const ask = (id: string, name: string) => basicQuestion(rules(id), find(name), seededRng(1)).answer;
    expect(ask('vegas-strip', 'Hard 11 vs 10')).toBe('double');
    expect(ask('european', 'Hard 11 vs 10')).toBe('hit'); // no hole card
    expect(ask('atlantic-city', 'Hard 16 vs 10')).toBe('surrender');
    expect(ask('vegas-strip', 'Hard 16 vs 10')).toBe('hit');
    expect(ask('vegas-strip', '8,8 vs A')).toBe('split');
    expect(ask('vegas-strip', 'Soft 18 vs 3')).toBe('double');
    expect(ask('european', 'Soft 18 vs 3')).toBe('stand'); // doubles on 9-11 only
  });

  it('shows real cards that make the hand', () => {
    const q = basicQuestion(rules('vegas-strip'), basicCards().find((c) => c.name === 'Soft 18 vs 3')!, seededRng(2));
    expect(q.player.map((c) => c.rank)).toEqual(['A', '7']);
    expect(q.dealerUp.rank).toBe('3');
    expect(q.options).not.toContain('split');
  });
});

describe('counting speed drill', () => {
  it('holds back 3-12 cards and the answer is the Hi-Lo count of the cards shown', () => {
    for (let seed = 1; seed < 20; seed++) {
      const run = countingRun(2, seededRng(seed));
      expect(run.cards.length).toBeGreaterThanOrEqual(104 - 12);
      expect(run.cards.length).toBeLessThanOrEqual(104 - 3);
      expect(run.answer).toBe(hiLoCount(run.cards));
    }
  });

  it('personal best: the fastest right answer per mode and deck count', () => {
    const result = (msPerCard: number, correct = true): CountingResult => ({
      decks: 1, mode: 'auto', correct, timeMs: msPerCard * 45, msPerCard, at: 0,
    });
    let bests = withResult({}, result(800));
    expect(bests[bestKey('auto', 1)].msPerCard).toBe(800);
    expect(isNewBest(bests, result(500, false))).toBe(false); // wrong answers never count
    expect(isNewBest(bests, result(900))).toBe(false); // slower
    bests = withResult(bests, result(600));
    expect(bests[bestKey('auto', 1)].msPerCard).toBe(600);
  });
});

describe('true count drill', () => {
  it('the answer is running count ÷ decks left, rounded down, and is one of the 4 choices', () => {
    const rng = seededRng(11);
    for (let i = 0; i < 200; i++) {
      const q = trueCountQuestion(rng, 6);
      expect(q.decksLeft * 2).toBe(Math.round(q.decksLeft * 2));
      expect(q.decksLeft).toBeGreaterThanOrEqual(0.5);
      expect(q.decksLeft).toBeLessThanOrEqual(5.5);
      expect(q.answer).toBe(wholeTrueCount(q.runningCount / q.decksLeft));
      expect(q.choices).toHaveLength(4);
      expect(new Set(q.choices).size).toBe(4);
      expect(q.choices).toContain(q.answer);
    }
  });

  it('typed answers: "+2", "2" and "−1" are read correctly', () => {
    expect(checkTyped('+2', 2)).toBe(true);
    expect(checkTyped(' 2 ', 2)).toBe(true);
    expect(checkTyped('−1', -1)).toBe(true);
    expect(checkTyped('-1', -1)).toBe(true);
    expect(checkTyped('2.5', 2)).toBe(false);
    expect(checkTyped('', 0)).toBe(false);
  });

  it('scores rounds; the best time only counts a perfect round', () => {
    let s = addRound(NO_TRUE_COUNT_STATS, 9, 20_000);
    expect(s).toEqual({ answered: ROUND_LENGTH, correct: 9, bestRoundMs: null });
    s = addRound(s, 10, 30_000);
    s = addRound(s, 10, 25_000);
    s = addRound(s, 10, 40_000);
    expect(s).toEqual({ answered: 40, correct: 39, bestRoundMs: 25_000 });
  });
});

describe('saved drill records', () => {
  it('survive a refresh and drop anything damaged', () => {
    const storage = fakeStorage();
    const stats = {
      ...EMPTY_DRILL_STATS,
      cards: { 'dev:16 vs 10': { box: 2, seen: 3, correct: 2 } },
      trueCount: { answered: 10, correct: 8, bestRoundMs: null },
    };
    saveDrillStats(stats, storage);
    expect(loadDrillStats(storage)).toEqual(stats);
    const bad = fakeStorage({ [DRILLS_KEY]: JSON.stringify({ cards: { a: { box: 9, seen: 1, correct: 0 }, b: 'x' }, trueCount: 'no' }) });
    expect(loadDrillStats(bad)).toEqual(EMPTY_DRILL_STATS);
    expect(loadDrillStats(fakeStorage({ [DRILLS_KEY]: 'not json' }))).toEqual(EMPTY_DRILL_STATS);
  });
});
