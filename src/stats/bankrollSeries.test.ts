import { describe, expect, it } from 'vitest';
import { addResult, BANKROLL_KEY, EMPTY_SERIES, loadBankrollSeries, saveBankrollSeries } from './bankrollSeries';

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}

describe('bankroll series', () => {
  it('adds each hand and keeps only the most recent', () => {
    let s = EMPTY_SERIES;
    for (const r of [10, -5, 20, 15]) s = addResult(s, r, 3);
    expect(s).toEqual({ offset: 1, results: [-5, 20, 15] });
  });

  it('saves and loads, and ignores damaged data', () => {
    const storage = memoryStorage();
    saveBankrollSeries({ offset: 2, results: [1, -3] }, storage);
    expect(loadBankrollSeries(storage)).toEqual({
      offset: 2,
      results: [1, -3],
    });
    storage.setItem(BANKROLL_KEY, JSON.stringify({ offset: -1, results: [1] }));
    expect(loadBankrollSeries(storage)).toEqual(EMPTY_SERIES);
    storage.setItem(BANKROLL_KEY, JSON.stringify({ offset: 0, results: [1, 'x'] }));
    expect(loadBankrollSeries(storage)).toEqual(EMPTY_SERIES);
  });
});
