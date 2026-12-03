import { describe, expect, it } from 'vitest';
import { canAddChip, CHIP_VALUES, chipBreakdown, chipLabel, maxAllowedBet, rackChips } from './chips';

const rules = { maxBet: 500 };

describe('chip breakdown', () => {
  it('uses the largest chips first', () => {
    expect(chipBreakdown(75)).toEqual({ chips: [50, 25], remainder: 0 });
    expect(chipBreakdown(1636)).toEqual({ chips: [1000, 500, 100, 25, 10, 1], remainder: 0 });
    expect(chipBreakdown(10)).toEqual({ chips: [10], remainder: 0 });
    expect(chipBreakdown(131_020)).toEqual({ chips: [100_000, 25_000, 5000, 1000, 20], remainder: 0 });
  });

  it('returns what chips cannot make as a remainder', () => {
    expect(chipBreakdown(12.5)).toEqual({ chips: [10, 1, 1], remainder: 0.5 });
    expect(chipBreakdown(0)).toEqual({ chips: [], remainder: 0 });
  });
});

describe('chip rack', () => {
  it('has exactly the twelve denominations, smallest first', () => {
    expect(CHIP_VALUES).toEqual([1, 5, 10, 20, 25, 50, 100, 500, 1000, 5000, 25_000, 100_000]);
  });

  it('knows which chips are within the table maximum', () => {
    expect(rackChips({ maxBet: 500 })).toEqual([1, 5, 10, 20, 25, 50, 100, 500]);
    expect(rackChips({ maxBet: 5000 })).toEqual([1, 5, 10, 20, 25, 50, 100, 500, 1000, 5000]);
    expect(rackChips({ maxBet: Infinity })).toEqual([...CHIP_VALUES]);
  });

  it('prints big values in thousands', () => {
    expect(CHIP_VALUES.map(chipLabel)).toEqual(['1', '5', '10', '20', '25', '50', '100', '500', '1K', '5K', '25K', '100K']);
  });
});

describe('bet limits', () => {
  it('max bet is the table max when the bankroll is bigger', () => {
    expect(maxAllowedBet(1000, rules)).toBe(500);
  });

  it('max bet is the bankroll (whole chips) when that is smaller', () => {
    expect(maxAllowedBet(87.5, rules)).toBe(87);
    expect(maxAllowedBet(0, rules)).toBe(0);
  });

  it('a chip can be added only if it stays within the limit', () => {
    expect(canAddChip(400, 100, 1000, rules)).toBe(true); // exactly 500
    expect(canAddChip(450, 100, 1000, rules)).toBe(false); // over table max
    expect(canAddChip(0, 50, 40, rules)).toBe(false); // over bankroll
    expect(canAddChip(25, 10, 40, rules)).toBe(true);
  });
});
