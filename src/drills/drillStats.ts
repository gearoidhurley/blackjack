// Everything the drills remember, saved in the browser.
import { browserStorage, readJsonObject, writeJson, type ReadStorage, type WriteStorage } from '../storage';
import type { CountingBests } from './countingDrill';
import type { CardStat } from './spacedRepetition';
import { NO_TRUE_COUNT_STATS, type TrueCountStats } from './trueCountDrill';

export const DRILLS_KEY = 'blackjack.drills.v1';

export interface DrillStats {
  countingBests: CountingBests;
  trueCount: TrueCountStats;
  /** Flashcard records by card ID (count plays and basic strategy). */
  cards: Record<string, CardStat>;
}

export const EMPTY_DRILL_STATS: DrillStats = { countingBests: {}, trueCount: NO_TRUE_COUNT_STATS, cards: {} };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const nonNeg = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

function isCardStat(v: unknown): v is CardStat {
  return isObj(v) && nonNeg(v.box) && v.box <= 5 && nonNeg(v.seen) && nonNeg(v.correct) && v.correct <= v.seen;
}

function isResult(v: unknown): boolean {
  return isObj(v) && typeof v.decks === 'number' && (v.mode === 'auto' || v.mode === 'tap') && typeof v.correct === 'boolean' && nonNeg(v.timeMs) && nonNeg(v.msPerCard) && nonNeg(v.at);
}

/** Load the drills' records. Anything damaged is dropped rather than crashing. */
export function loadDrillStats(storage: ReadStorage | undefined = browserStorage()): DrillStats {
  const data = readJsonObject(DRILLS_KEY, storage);
  if (!data) return { ...EMPTY_DRILL_STATS };
  const bests = isObj(data.countingBests) ? data.countingBests : {};
  const cards = isObj(data.cards) ? data.cards : {};
  const tc = isObj(data.trueCount) ? data.trueCount : {};
  return {
    countingBests: Object.fromEntries(Object.entries(bests).filter(([, v]) => isResult(v))) as CountingBests,
    trueCount: {
      answered: nonNeg(tc.answered) ? tc.answered : 0,
      correct: nonNeg(tc.correct) && nonNeg(tc.answered) && tc.correct <= tc.answered ? tc.correct : 0,
      bestRoundMs: nonNeg(tc.bestRoundMs) ? tc.bestRoundMs : null,
    },
    cards: Object.fromEntries(Object.entries(cards).filter(([, v]) => isCardStat(v))) as Record<string, CardStat>,
  };
}

export function saveDrillStats(stats: DrillStats, storage: WriteStorage | undefined = browserStorage()): void {
  writeJson(DRILLS_KEY, stats, storage);
}
