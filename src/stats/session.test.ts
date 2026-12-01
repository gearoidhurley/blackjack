import { describe, expect, it } from 'vitest';
import { clearSession, loadSession, saveSession, SESSION_KEY } from './session';

/** A pretend localStorage that just keeps values in a Map. */
function fakeStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
}

describe('saved session', () => {
  it('round-trips bankroll and last bet', () => {
    const storage = fakeStorage();
    saveSession({ bankroll: 1012.5, lastBet: 25 }, storage);
    expect(loadSession(storage)).toEqual({ bankroll: 1012.5, lastBet: 25 });
  });

  it('returns null when nothing is saved', () => {
    expect(loadSession(fakeStorage())).toBeNull();
  });

  it('ignores corrupted or invalid data instead of crashing', () => {
    expect(loadSession(fakeStorage({ [SESSION_KEY]: 'not json{' }))).toBeNull();
    expect(loadSession(fakeStorage({ [SESSION_KEY]: '{"bankroll":"lots","lastBet":10}' }))).toBeNull();
    expect(loadSession(fakeStorage({ [SESSION_KEY]: '{"bankroll":-50,"lastBet":10}' }))).toBeNull();
    expect(loadSession(fakeStorage({ [SESSION_KEY]: 'null' }))).toBeNull();
  });

  it('clear removes the saved session', () => {
    const storage = fakeStorage();
    saveSession({ bankroll: 500, lastBet: 10 }, storage);
    clearSession(storage);
    expect(loadSession(storage)).toBeNull();
  });

  it('keeps working when storage is unavailable or throws', () => {
    const broken = {
      getItem: () => { throw new Error('blocked'); },
      setItem: () => { throw new Error('full'); },
      removeItem: () => { throw new Error('blocked'); },
    };
    expect(loadSession(broken)).toBeNull();
    expect(() => saveSession({ bankroll: 1, lastBet: 1 }, broken)).not.toThrow();
    expect(() => clearSession(broken)).not.toThrow();
    expect(loadSession(undefined)).toBeNull();
  });
});
