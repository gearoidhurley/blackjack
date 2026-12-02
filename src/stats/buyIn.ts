// Checking what the player types as a buy-in amount.
import { formatNumber as fmt, parseWholeNumber } from '../numberInput';

/** Default minimum: the default table minimum. The screen passes the current table minimum. */
export const BUY_IN_MIN = 10;
export const BUY_IN_MAX = 100_000;

export type BuyInResult = { ok: true; amount: number } | { ok: false; error: string };

/**
 * Turn typed text into a buy-in amount, or a clear error.
 * Whole numbers only; thousands commas ("1,000") are fine.
 */
export function parseBuyIn(text: string, min = BUY_IN_MIN, max = BUY_IN_MAX): BuyInResult {
  const parsed = parseWholeNumber(text);
  if (!parsed.ok) {
    const error = {
      empty: 'Enter an amount to buy in.',
      negative: 'The amount must be more than zero.',
      decimal: 'Whole chips only: no decimals.',
      'not-a-number': 'Numbers only, please (for example 500).',
    }[parsed.reason];
    return { ok: false, error };
  }
  const amount = parsed.value;
  if (amount === 0) return { ok: false, error: 'The amount must be more than zero.' };
  if (amount < min) return { ok: false, error: `The minimum buy-in is ${fmt(min)}.` };
  if (amount > max) return { ok: false, error: `The maximum buy-in is ${fmt(max)}.` };
  return { ok: true, amount };
}
