// Saving your bankroll in the browser so it survives a page reload.
// The data is checked carefully when loading: it could be missing, from an
// older version, or edited by hand.
import { DEFAULT_RULES, MAX_SPOTS } from '../engine';
import { CHIP_VALUES, type ChipValue } from '../ui/chips';
import { browserStorage, readJsonObject, removeKey, writeJson, type ReadStorage, type WriteStorage } from '../storage';

export interface SavedSession {
  bankroll: number;
  lastBet: number;
  /** The chips that made up the last bet, in the order placed (for Rebet). */
  lastBetChips?: ChipValue[];
  /** With several spots: each spot's chips, in spot order (for Rebet). lastBet is their total. */
  lastSpotChips?: ChipValue[][];
  /** Everything bought in this session. */
  totalBoughtIn: number;
}

export const SESSION_KEY = 'blackjack.session.v1';

export function loadSession(storage: ReadStorage | undefined = browserStorage()): SavedSession | null {
  const data = readJsonObject(SESSION_KEY, storage);
  if (!data) return null;
  const { bankroll, lastBet, totalBoughtIn, lastBetChips, lastSpotChips } = data;
  if (!isNonNegativeNumber(bankroll) || !isNonNegativeNumber(lastBet)) return null;
  // Saves from before buy-ins existed have no total: everyone started with 1,000 then.
  const boughtIn = isNonNegativeNumber(totalBoughtIn) ? totalBoughtIn : DEFAULT_RULES.startingBankroll;
  const session: SavedSession = { bankroll, lastBet, totalBoughtIn: boughtIn };
  // The chip list is only trusted if every chip is real and they add up to the last bet.
  if (isChipList(lastBetChips) && lastBetChips.reduce((a, b) => a + b, 0) === lastBet) {
    session.lastBetChips = lastBetChips;
  }
  // Same for the per-spot lists: 1 to 7 chip lists (empty = that circle sat out) adding up to the last bet.
  if (
    Array.isArray(lastSpotChips) &&
    lastSpotChips.length >= 1 &&
    lastSpotChips.length <= MAX_SPOTS &&
    lastSpotChips.every((chips) => (Array.isArray(chips) && chips.length === 0) || isChipList(chips)) &&
    (lastSpotChips as ChipValue[][]).flat().reduce((a, b) => a + b, 0) === lastBet
  ) {
    session.lastSpotChips = lastSpotChips as ChipValue[][];
  }
  return session;
}

function isChipList(value: unknown): value is ChipValue[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((v) => (CHIP_VALUES as readonly unknown[]).includes(v))
  );
}

export function saveSession(session: SavedSession, storage: WriteStorage | undefined = browserStorage()): void {
  writeJson(SESSION_KEY, session, storage);
}

export function clearSession(storage: WriteStorage | undefined = browserStorage()): void {
  removeKey(SESSION_KEY, storage);
}

function isNonNegativeNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}
