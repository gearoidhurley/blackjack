// Saving your bankroll in the browser so it survives a page reload.
// The data is checked carefully when loading: it could be missing, from an
// older version, or edited by hand.
import { browserStorage, readJsonObject, removeKey, writeJson, type ReadStorage, type WriteStorage } from '../storage';

export interface SavedSession {
  bankroll: number;
  lastBet: number;
}

export const SESSION_KEY = 'blackjack.session.v1';

export function loadSession(storage: ReadStorage | undefined = browserStorage()): SavedSession | null {
  const data = readJsonObject(SESSION_KEY, storage);
  if (!data) return null;
  const { bankroll, lastBet } = data;
  if (!isNonNegativeNumber(bankroll) || !isNonNegativeNumber(lastBet)) return null;
  return { bankroll, lastBet };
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
