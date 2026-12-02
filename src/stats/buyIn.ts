// Checking what the player types as a buy-in amount.

export const BUY_IN_MIN = 10; // the table minimum: any less and you couldn't place a bet
export const BUY_IN_MAX = 100_000;

export type BuyInResult = { ok: true; amount: number } | { ok: false; error: string };

const fmt = (n: number) => n.toLocaleString('en-US');

/**
 * Turn typed text into a buy-in amount, or a clear error.
 * Whole numbers only; thousands commas ("1,000") are fine.
 */
export function parseBuyIn(text: string, min = BUY_IN_MIN, max = BUY_IN_MAX): BuyInResult {
  const trimmed = text.trim();
  if (trimmed === '') return { ok: false, error: 'Enter an amount to buy in.' };

  if (/^-\s*[\d,.]+$/.test(trimmed)) return { ok: false, error: 'The amount must be more than zero.' };
  if (/^\d[\d,]*\.\d*$/.test(trimmed)) return { ok: false, error: 'Whole chips only: no decimals.' };

  // Plain digits, or digits with commas in the usual thousands places.
  if (!/^\d+$/.test(trimmed) && !/^\d{1,3}(,\d{3})+$/.test(trimmed)) {
    return { ok: false, error: 'Numbers only, please (for example 500).' };
  }

  const amount = Number(trimmed.replaceAll(',', ''));
  if (amount === 0) return { ok: false, error: 'The amount must be more than zero.' };
  if (amount < min) return { ok: false, error: `The minimum buy-in is ${fmt(min)}.` };
  if (amount > max) return { ok: false, error: `The maximum buy-in is ${fmt(max)}.` };
  return { ok: true, amount };
}
