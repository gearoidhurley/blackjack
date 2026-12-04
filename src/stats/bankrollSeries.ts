// Your up/down figure after every hand of the session, for the bankroll chart.
// It's the bankroll minus everything bought in, so buying more chips doesn't
// look like a win. Kept to the most recent hands so it stays small.
import { browserStorage, readJsonObject, removeKey, writeJson, type ReadStorage, type WriteStorage } from '../storage';

export const BANKROLL_KEY = 'blackjack.bankroll.v1';
export const SERIES_LIMIT = 5000;

export interface BankrollSeries {
  /** Hands played before the first saved point (older ones were dropped). */
  offset: number;
  /** Up (+) or down (−) after each hand. */
  results: number[];
}

export const EMPTY_SERIES: BankrollSeries = { offset: 0, results: [] };

export function addResult(series: BankrollSeries, result: number, limit = SERIES_LIMIT): BankrollSeries {
  const results = [...series.results, result];
  const extra = Math.max(0, results.length - limit);
  return {
    offset: series.offset + extra,
    results: extra > 0 ? results.slice(extra) : results,
  };
}

export function loadBankrollSeries(storage: ReadStorage | undefined = browserStorage()): BankrollSeries {
  const data = readJsonObject(BANKROLL_KEY, storage);
  if (!data) return EMPTY_SERIES;
  const { offset, results } = data;
  if (typeof offset !== 'number' || !Number.isInteger(offset) || offset < 0) return EMPTY_SERIES;
  if (!Array.isArray(results) || !results.every((r) => typeof r === 'number' && Number.isFinite(r))) return EMPTY_SERIES;
  return { offset, results: results.slice(-SERIES_LIMIT) as number[] };
}

export function saveBankrollSeries(series: BankrollSeries, storage: WriteStorage | undefined = browserStorage()): void {
  writeJson(BANKROLL_KEY, series, storage);
}

export function clearBankrollSeries(storage: WriteStorage | undefined = browserStorage()): void {
  removeKey(BANKROLL_KEY, storage);
}
