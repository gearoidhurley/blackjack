// Checking the table minimum and maximum bet typed in Settings.
import { formatNumber as fmt, parseWholeNumber } from '../numberInput';

export const LIMIT_FLOOR = 1;
export const LIMIT_CEILING = 100_000;

/** A table maximum of "No limit". (Saved as null, since a saved file can't hold Infinity.) */
export const NO_LIMIT = Infinity;

export interface TableLimits {
  minBet: number;
  /** NO_LIMIT (Infinity) = no table maximum. */
  maxBet: number;
}

/** "500", or "No limit". */
export function formatLimit(maxBet: number): string {
  return maxBet === NO_LIMIT ? 'No limit' : fmt(maxBet);
}

export type TableLimitsResult =
  | ({ ok: true } & TableLimits)
  | { ok: false; error: string; field: 'min' | 'max' };

function readLimit(text: string, label: 'minimum' | 'maximum'): { ok: true; value: number } | { ok: false; error: string } {
  const parsed = parseWholeNumber(text);
  if (!parsed.ok) {
    const error = {
      empty: `Enter a ${label} bet.`,
      negative: `The ${label} bet must be at least ${LIMIT_FLOOR}.`,
      decimal: `The ${label} bet must be a whole number.`,
      'not-a-number': `The ${label} bet must be a number (for example ${label === 'minimum' ? 10 : 500}).`,
    }[parsed.reason];
    return { ok: false, error };
  }
  if (parsed.value < LIMIT_FLOOR) return { ok: false, error: `The ${label} bet must be at least ${LIMIT_FLOOR}.` };
  if (parsed.value > LIMIT_CEILING) return { ok: false, error: `The ${label} bet can be at most ${fmt(LIMIT_CEILING)}.` };
  return { ok: true, value: parsed.value };
}

/**
 * Check typed table limits: whole numbers, at least 1, and the maximum above
 * the minimum. A maximum of null means "No limit".
 */
export function parseTableLimits(minText: string, maxText: string | null): TableLimitsResult {
  const min = readLimit(minText, 'minimum');
  if (!min.ok) return { ok: false, error: min.error, field: 'min' };
  if (maxText === null) return { ok: true, minBet: min.value, maxBet: NO_LIMIT };
  const max = readLimit(maxText, 'maximum');
  if (!max.ok) return { ok: false, error: max.error, field: 'max' };
  if (max.value <= min.value) {
    return {
      ok: false,
      error: `The maximum bet must be greater than the minimum (${fmt(min.value)}).`,
      field: 'max',
    };
  }
  return { ok: true, minBet: min.value, maxBet: max.value };
}

/** True if a pair of numbers (e.g. loaded from storage) is a valid set of limits. */
export function isValidTableLimits(minBet: unknown, maxBet: unknown): minBet is number {
  return (
    typeof minBet === 'number' &&
    typeof maxBet === 'number' &&
    parseTableLimits(String(minBet), maxBet === NO_LIMIT ? null : String(maxBet)).ok
  );
}
