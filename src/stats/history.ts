// Hand history: the last 50 rounds, newest first, saved in the browser.
//
// Each round records your hands (cards, bet, result), the dealer's up-card
// and final hand, the true count when you bet, and every decision you made
// with the trainer's verdict on it (correct or a mistake, and the right play).
// Verdicts are worked out whether or not the trainer is switched on.
import {
  correctPlay,
  RANKS,
  SUITS,
  type Action,
  type BlackjackGame,
  type Card,
  type Decision,
  type Outcome,
  type StrategyRules,
} from '../engine';
import { browserStorage, removeKey, writeJson, type ReadStorage, type WriteStorage } from '../storage';

export const HISTORY_KEY = 'blackjack.history.v1';
export const HISTORY_LIMIT = 50;

export interface HistoryHand {
  /** Which betting circle (0 = the first, played first). */
  spot: number;
  /** The hand's final cards. */
  cards: Card[];
  bet: number;
  doubled: boolean;
  outcome: Outcome;
  /** Chips returned at the end (stake included). */
  payout: number;
}

export interface HistoryDecision {
  /** Which hand it was made on (an index into the round's hands). */
  hand: number;
  /** Your cards just before deciding (for insurance: your first two). */
  cards: Card[];
  action: Action;
  /** The trainer's right play at that true count. */
  correct: Action;
  verdict: 'correct' | 'mistake';
  /** True count when you decided. */
  trueCount: number;
}

export interface HistoryEntry {
  /** Hand number, counting on from the previous entry (so it keeps going across page reloads). */
  round: number;
  /** When it finished (ms since 1970). */
  at: number;
  dealerUp: Card;
  dealerCards: Card[];
  /** True count when the bet was placed. */
  trueCount: number;
  hands: HistoryHand[];
  decisions: HistoryDecision[];
  /** Profit (+) or loss (-) for the round, insurance included. */
  net: number;
}

/**
 * Record a finished round. `decisions` are the trainer's notes for the round
 * and `decisionHands` the ID of the hand each was made on (same order).
 */
export function historyEntry(
  game: BlackjackGame,
  decisions: readonly Decision[],
  decisionHands: readonly number[],
  startTrueCount: number,
  at: number,
): HistoryEntry {
  const rules: StrategyRules = game.rules;
  const handIndex = new Map(game.playerHands.map((h, i) => [h.id, i]));
  return {
    round: game.roundNumber,
    at,
    dealerUp: { ...game.dealerCards[0] },
    dealerCards: game.dealerCards.map((c) => ({ ...c })),
    trueCount: roundCount(startTrueCount),
    hands: game.playerHands.map((h) => ({
      spot: h.spot,
      cards: h.cards.map((c) => ({ ...c })),
      bet: h.bet,
      doubled: h.doubled,
      outcome: h.outcome ?? 'lose',
      payout: h.payout,
    })),
    decisions: decisions.map((d, i) => {
      const { correct } = correctPlay(rules, d);
      return {
        hand: handIndex.get(decisionHands[i]) ?? 0,
        cards: d.cards.map((c) => ({ ...c })),
        action: d.action,
        correct,
        verdict: d.action === correct ? 'correct' : 'mistake',
        trueCount: roundCount(d.trueCount ?? 0),
      };
    }),
    net: game.lastRoundNet,
  };
}

/** Newest first, never more than 50. The new entry is numbered on from the last one. */
export function addToHistory(history: readonly HistoryEntry[], entry: HistoryEntry): HistoryEntry[] {
  const numbered = { ...entry, round: (history[0]?.round ?? 0) + 1 };
  return [numbered, ...history].slice(0, HISTORY_LIMIT);
}

/** One decimal place is plenty, and keeps the saved file small. */
function roundCount(tc: number): number {
  return Math.round(tc * 10) / 10;
}

// ---------- Saving and loading ----------

export function saveHistory(history: readonly HistoryEntry[], storage: WriteStorage | undefined = browserStorage()): void {
  writeJson(HISTORY_KEY, history, storage);
}

export function clearHistory(storage: WriteStorage | undefined = browserStorage()): void {
  removeKey(HISTORY_KEY, storage);
}

/** Load the saved history. Anything damaged is left out rather than crashing. */
export function loadHistory(storage: ReadStorage | undefined = browserStorage()): HistoryEntry[] {
  let data: unknown;
  try {
    const raw = storage?.getItem(HISTORY_KEY);
    data = raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  return data.filter(isEntry).slice(0, HISTORY_LIMIT);
}

const ACTIONS: readonly string[] = ['hit', 'stand', 'double', 'split', 'surrender', 'insurance', 'no-insurance'];
const OUTCOMES: readonly string[] = ['blackjack', 'win', 'push', 'lose', 'bust', 'surrender'];
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const obj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function isCard(v: unknown): v is Card {
  return obj(v) && (RANKS as readonly unknown[]).includes(v.rank) && (SUITS as readonly unknown[]).includes(v.suit);
}

const isCards = (v: unknown): v is Card[] => Array.isArray(v) && v.every(isCard);

function isHand(v: unknown): v is HistoryHand {
  return (
    obj(v) &&
    num(v.spot) &&
    isCards(v.cards) &&
    num(v.bet) &&
    typeof v.doubled === 'boolean' &&
    OUTCOMES.includes(v.outcome as string) &&
    num(v.payout)
  );
}

function isDecision(v: unknown): v is HistoryDecision {
  return (
    obj(v) &&
    num(v.hand) &&
    isCards(v.cards) &&
    ACTIONS.includes(v.action as string) &&
    ACTIONS.includes(v.correct as string) &&
    (v.verdict === 'correct' || v.verdict === 'mistake') &&
    num(v.trueCount)
  );
}

function isEntry(v: unknown): v is HistoryEntry {
  return (
    obj(v) &&
    num(v.round) &&
    num(v.at) &&
    isCard(v.dealerUp) &&
    isCards(v.dealerCards) &&
    num(v.trueCount) &&
    Array.isArray(v.hands) &&
    v.hands.length > 0 &&
    v.hands.every(isHand) &&
    Array.isArray(v.decisions) &&
    v.decisions.every(isDecision) &&
    num(v.net)
  );
}
