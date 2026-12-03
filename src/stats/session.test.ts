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
  it('round-trips bankroll, last bet and total bought in', () => {
    const storage = fakeStorage();
    saveSession({ bankroll: 1012.5, lastBet: 25, totalBoughtIn: 1500 }, storage);
    expect(loadSession(storage)).toEqual({ bankroll: 1012.5, lastBet: 25, totalBoughtIn: 1500 });
  });

  it('treats an older save (no buy-in total) as 1,000 bought in', () => {
    const storage = fakeStorage({ [SESSION_KEY]: '{"bankroll":1255,"lastBet":85}' });
    expect(loadSession(storage)).toEqual({ bankroll: 1255, lastBet: 85, totalBoughtIn: 1000 });
  });

  it('remembers the chips that made up the last bet, for Rebet', () => {
    const storage = fakeStorage();
    saveSession({ bankroll: 940, lastBet: 60, lastBetChips: [25, 25, 5, 5], totalBoughtIn: 1000 }, storage);
    expect(loadSession(storage)?.lastBetChips).toEqual([25, 25, 5, 5]);
  });

  it("drops a chip list that's damaged or doesn't add up to the last bet", () => {
    const bad = [[25, 25], [25, 25, 7, 3], 'lots', []];
    for (const lastBetChips of bad) {
      const storage = fakeStorage({
        [SESSION_KEY]: JSON.stringify({ bankroll: 940, lastBet: 60, lastBetChips, totalBoughtIn: 1000 }),
      });
      expect(loadSession(storage)).toEqual({ bankroll: 940, lastBet: 60, totalBoughtIn: 1000 });
    }
  });

  it('remembers each spot\'s chips, and drops per-spot lists that don\'t add up', () => {
    const storage = fakeStorage();
    saveSession({ bankroll: 900, lastBet: 35, lastSpotChips: [[25], [5, 5]], totalBoughtIn: 1000 }, storage);
    expect(loadSession(storage)?.lastSpotChips).toEqual([[25], [5, 5]]);
    // A circle that sat out is saved as an empty list.
    saveSession({ bankroll: 900, lastBet: 25, lastSpotChips: [[], [25]], totalBoughtIn: 1000 }, storage);
    expect(loadSession(storage)?.lastSpotChips).toEqual([[], [25]]);
    // Seven circles of 5 is a full table; an eighth circle is one too many.
    const sevenFives = Array.from({ length: 7 }, () => [5]);
    expect(
      loadSession(fakeStorage({ [SESSION_KEY]: JSON.stringify({ bankroll: 9, lastBet: 35, lastSpotChips: sevenFives, totalBoughtIn: 9 }) }))
        ?.lastSpotChips,
    ).toEqual(sevenFives);
    for (const lastSpotChips of [[[25], [5]], [[25], [7]], [...sevenFives, []], 'x']) {
      const bad = fakeStorage({ [SESSION_KEY]: JSON.stringify({ bankroll: 9, lastBet: 35, lastSpotChips, totalBoughtIn: 9 }) });
      expect(loadSession(bad)?.lastSpotChips).toBeUndefined();
    }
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
    saveSession({ bankroll: 500, lastBet: 10, totalBoughtIn: 500 }, storage);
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
    expect(() => saveSession({ bankroll: 1, lastBet: 1, totalBoughtIn: 1 }, broken)).not.toThrow();
    expect(() => clearSession(broken)).not.toThrow();
  });
});
