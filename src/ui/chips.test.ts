import { describe, expect, it } from 'vitest';
import { canAddChip, CHIP_VALUES, chipBreakdown, chipLabel, maxAllowedBet, trayChips, trayNeedsBuyIn } from './chips';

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

  it('prints big values in thousands', () => {
    expect(CHIP_VALUES.map(chipLabel)).toEqual(['1', '5', '10', '20', '25', '50', '100', '500', '1K', '5K', '25K', '100K']);
  });
});

describe('chip tray: only chips you can use', () => {
  const limits = { minBet: 10, maxBet: 500 };

  it('hides chips over the table maximum', () => {
    expect(trayChips(1_000_000, [0], { maxBet: 500 })).toEqual([1, 5, 10, 20, 25, 50, 100, 500]);
    expect(trayChips(1_000_000, [0], { maxBet: 5000 })).toEqual([1, 5, 10, 20, 25, 50, 100, 500, 1000, 5000]);
    expect(trayChips(1_000_000, [0], { maxBet: Infinity })).toEqual([...CHIP_VALUES]);
  });

  it('hides chips worth more than your bankroll', () => {
    expect(trayChips(30, [0], { maxBet: Infinity })).toEqual([1, 5, 10, 20, 25]);
    expect(trayChips(7.5, [0], limits)).toEqual([1, 5]);
  });

  it('as you bet, chips you can no longer cover disappear', () => {
    // 100 in the stack, 80 already on the circle: only 20 left.
    expect(trayChips(100, [80], limits)).toEqual([1, 5, 10, 20]);
    // Circle at 450 of a 500 maximum: 100 and 500 won't fit any more.
    expect(trayChips(10_000, [450], limits)).toEqual([1, 5, 10, 20, 25, 50]);
  });

  it('with several circles, a chip shows if it fits on any of them', () => {
    // Spot 1 is at the 500 maximum, spot 2 is empty: chips up to 500 still fit spot 2.
    expect(trayChips(10_000, [500, 0], limits)).toEqual([1, 5, 10, 20, 25, 50, 100, 500]);
    expect(trayChips(10_000, [500, 500], limits)).toEqual([]);
  });

  it('chips come back when the bankroll goes up (a win or a buy-in)', () => {
    expect(trayChips(40, [0], limits)).toEqual([1, 5, 10, 20, 25]);
    expect(trayChips(140, [0], limits)).toEqual([1, 5, 10, 20, 25, 50, 100]);
  });

  it('shows Buy in when not even the smallest chip or the table minimum is covered', () => {
    expect(trayNeedsBuyIn(0, [0], limits)).toBe(true);
    expect(trayNeedsBuyIn(0.5, [0], limits)).toBe(true);
    expect(trayNeedsBuyIn(7, [0], limits)).toBe(true); // a 5 and a 1 chip, but below the 10 minimum
    expect(trayNeedsBuyIn(100, [100], limits)).toBe(true); // every chip already on the circle
    expect(trayNeedsBuyIn(10, [0], limits)).toBe(false);
    expect(trayNeedsBuyIn(100, [60], limits)).toBe(false);
    // Every circle at the table maximum empties the tray too, but that's not a reason to buy in.
    expect(trayChips(10_000, [500], limits)).toEqual([]);
    expect(trayNeedsBuyIn(10_000, [500], limits)).toBe(false);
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
