// Reading a whole number typed by the player (buy-in amount, table limits).
// Shared so every number box in the game accepts and rejects the same things.

export type WholeNumberResult =
  | { ok: true; value: number }
  | { ok: false; reason: 'empty' | 'negative' | 'decimal' | 'not-a-number' };

/** Whole numbers only; thousands commas ("1,000") and surrounding spaces are fine. */
export function parseWholeNumber(text: string): WholeNumberResult {
  const trimmed = text.trim();
  if (trimmed === '') return { ok: false, reason: 'empty' };
  if (/^-\s*[\d,.]+$/.test(trimmed)) return { ok: false, reason: 'negative' };
  if (/^\d[\d,]*\.\d*$/.test(trimmed)) return { ok: false, reason: 'decimal' };
  // Plain digits, or digits with commas in the usual thousands places.
  if (!/^\d+$/.test(trimmed) && !/^\d{1,3}(,\d{3})+$/.test(trimmed)) return { ok: false, reason: 'not-a-number' };
  return { ok: true, value: Number(trimmed.replaceAll(',', '')) };
}

export const formatNumber = (n: number) => n.toLocaleString('en-US');
