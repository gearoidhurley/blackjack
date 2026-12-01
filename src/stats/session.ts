// Saving your bankroll in the browser so it survives a page reload.
//
// localStorage is a small key-value store built into every browser. It only
// holds text, so we save the data as JSON and check it carefully when loading
// (it could be missing, from an older version, or edited by hand).
//
// The functions take the storage as a parameter so tests can pass a fake one.

export interface SavedSession {
  bankroll: number;
  lastBet: number;
}

type ReadStorage = Pick<Storage, 'getItem'>;
type WriteStorage = Pick<Storage, 'setItem' | 'removeItem'>;

export const SESSION_KEY = 'blackjack.session.v1';

/** The browser's localStorage, or undefined if it's unavailable (e.g. some private modes). */
export function browserStorage(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

export function loadSession(storage: ReadStorage | undefined = browserStorage()): SavedSession | null {
  try {
    const raw = storage?.getItem(SESSION_KEY);
    if (!raw) return null;
    const data: unknown = JSON.parse(raw);
    if (typeof data !== 'object' || data === null) return null;
    const { bankroll, lastBet } = data as Record<string, unknown>;
    if (!isNonNegativeNumber(bankroll) || !isNonNegativeNumber(lastBet)) return null;
    return { bankroll, lastBet };
  } catch {
    return null; // corrupted data: just start fresh
  }
}

export function saveSession(session: SavedSession, storage: WriteStorage | undefined = browserStorage()): void {
  try {
    storage?.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // Storage full or blocked: the game still works, it just won't remember.
  }
}

export function clearSession(storage: WriteStorage | undefined = browserStorage()): void {
  try {
    storage?.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
}

function isNonNegativeNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}
