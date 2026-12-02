// Trainer options: the bet unit and the maximum spread for the betting ramp.
import { formatNumber as fmt, parseWholeNumber } from '../numberInput';

/** Spread choices: the largest bet, in units (1-8 = up to 8 units). */
export const SPREAD_OPTIONS = [2, 4, 6, 8, 10, 12, 16, 20] as const;
export const UNIT_MAX = 100_000;

export type BetUnitResult = { ok: true; unit: number | null } | { ok: false; error: string };

/**
 * The bet unit typed in Settings. Blank means "use the table minimum".
 * Otherwise a whole number of chips from 1 to 100,000.
 */
export function parseBetUnit(text: string): BetUnitResult {
  if (text.trim() === '') return { ok: true, unit: null };
  const parsed = parseWholeNumber(text);
  if (!parsed.ok) {
    const error = {
      empty: '',
      negative: 'The unit must be more than zero.',
      decimal: 'Whole chips only: no decimals.',
      'not-a-number': 'Numbers only, please (for example 25).',
    }[parsed.reason];
    return { ok: false, error };
  }
  if (parsed.value === 0) return { ok: false, error: 'The unit must be more than zero.' };
  if (parsed.value > UNIT_MAX) return { ok: false, error: `The largest unit is ${fmt(UNIT_MAX)}.` };
  return { ok: true, unit: parsed.value };
}

/** The unit actually used: your own, or the table minimum. */
export const effectiveUnit = (unit: number | null, minBet: number): number => unit ?? minBet;

export function isValidBetUnit(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= UNIT_MAX);
}
