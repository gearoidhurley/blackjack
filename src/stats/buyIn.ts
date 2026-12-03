// Checking what the player types as a buy-in amount.
import { formatNumber as fmt, parseWholeNumber } from '../numberInput';

/**
 * There's no maximum buy-in: any positive whole number of chips. The only
 * ceiling is the largest whole number a computer can count exactly
 * (about 9 quadrillion), so a chip is never lost to rounding.
 */
export const BUY_IN_CEILING = Number.MAX_SAFE_INTEGER;

export type BuyInResult = { ok: true; amount: number } | { ok: false; error: string };

/**
 * Turn typed text into a buy-in amount, or a clear error.
 * Whole numbers only; thousands commas ("1,000") are fine. `min` is only
 * raised mid-hand, where you must buy at least what the double or split needs.
 */
export function parseBuyIn(text: string, min = 1): BuyInResult {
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
  if (amount > BUY_IN_CEILING) return { ok: false, error: 'That number is too large to count exactly.' };
  if (amount < min) return { ok: false, error: `You need at least ${fmt(min)}.` };
  return { ok: true, amount };
}
