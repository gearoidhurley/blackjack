// Chip maths for the betting screen. Plain functions, so they're easy to test.
import type { Rules } from '../engine';

/** The table's denominations (each has its own colour, see styles.css). */
export const CHIP_VALUES = [1, 5, 10, 20, 25, 50, 100, 500, 1000, 5000, 25_000, 100_000] as const;
export type ChipValue = (typeof CHIP_VALUES)[number];

/** The value printed on a chip: 1,000 and up as "1K", "5K", "25K", "100K". */
export function chipLabel(value: number): string {
  return value >= 1000 ? `${value / 1000}K` : String(value);
}

/** Chips within the table maximum (the tray shows every chip, greying out the rest). */
export function rackChips(rules: Pick<Rules, 'maxBet'>): ChipValue[] {
  return CHIP_VALUES.filter((value) => value <= rules.maxBet);
}

/** The most you can bet right now: the table max, or your whole-chip bankroll if that's lower. */
export function maxAllowedBet(bankroll: number, rules: Pick<Rules, 'maxBet'>): number {
  return Math.max(0, Math.min(rules.maxBet, Math.floor(bankroll)));
}

export function canAddChip(currentBet: number, chip: number, bankroll: number, rules: Pick<Rules, 'maxBet'>): boolean {
  return currentBet + chip <= maxAllowedBet(bankroll, rules);
}

/**
 * Which chips make up an amount, largest first (75 -> 50, 25).
 * Anything that can't be made from chips (e.g. 2.5 of a half-chip insurance
 * bet) comes back as `remainder`.
 */
export function chipBreakdown(amount: number): { chips: ChipValue[]; remainder: number } {
  const chips: ChipValue[] = [];
  let left = amount;
  for (const value of [...CHIP_VALUES].reverse()) {
    while (left >= value) {
      chips.push(value);
      left -= value;
    }
  }
  return { chips, remainder: left };
}
