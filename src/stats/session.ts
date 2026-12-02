// Saving your bankroll in the browser so it survives a page reload.
// The data is checked carefully when loading: it could be missing, from an
// older version, or edited by hand.
import { DEFAULT_RULES } from '../engine';
import { browserStorage, readJsonObject, removeKey, writeJson, type ReadStorage, type WriteStorage } from '../storage';

export interface SavedSession {
  bankroll: number;
  lastBet: number;
  /** Everything bought in this session. */
  totalBoughtIn: number;
}

export const SESSION_KEY = 'blackjack.session.v1';

export function loadSession(storage: ReadStorage | undefined = browserStorage()): SavedSession | null {
  const data = readJsonObject(SESSION_KEY, storage);
  if (!data) return null;
  const { bankroll, lastBet, totalBoughtIn } = data;
  if (!isNonNegativeNumber(bankroll) || !isNonNegativeNumber(lastBet)) return null;
  // Saves from before buy-ins existed have no total: everyone started with 1,000 then.
  const boughtIn = isNonNegativeNumber(totalBoughtIn) ? totalBoughtIn : DEFAULT_RULES.startingBankroll;
  return { bankroll, lastBet, totalBoughtIn: boughtIn };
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
