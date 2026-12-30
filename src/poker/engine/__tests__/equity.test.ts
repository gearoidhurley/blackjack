import { describe, expect, it } from 'vitest';
import { parseCards } from '../cards';
import { categoryOf, evaluate } from '../evaluator';
import { chanceToHit, equity, handClassCombos, handClassEquity, requiredEquity } from '../equity';

// Expected numbers are from SPEC.md. Never change them to make a test pass.
// "About" in the spec means within half a percentage point here.
const within = (actual: number, expectedPercent: number, tolerance: number) =>
  expect(Math.abs(actual * 100 - expectedPercent)).toBeLessThanOrEqual(tolerance);

describe('preflop equity (every board, every suit combination)', () => {
  it('AA vs KK is about 82%', () => within(handClassEquity('AA', 'KK'), 82, 0.5), 60_000);
  it('AKs vs QQ is about 46%', () => within(handClassEquity('AKs', 'QQ'), 46, 0.5), 60_000);
});

describe('hand classes', () => {
  it('have 6 pair, 4 suited and 12 offsuit combinations', () => {
    expect(handClassCombos('AA')).toHaveLength(6);
    expect(handClassCombos('AKs')).toHaveLength(4);
    expect(handClassCombos('AKo')).toHaveLength(12);
  });
  it('rejects nonsense', () => {
    expect(() => handClassCombos('AK')).toThrow();
    expect(() => handClassCombos('AAs')).toThrow();
    expect(() => handClassCombos('XYs')).toThrow();
  });
});

describe('equity on a board', () => {
  it('splits the pot when the board plays', () => {
    expect(equity([parseCards('2c 3d'), parseCards('4c 5d')], parseCards('Ah Kh Qh Jh Th'))).toEqual([0.5, 0.5]);
  });
  it('counts river outs exactly', () => {
    // A set on the turn against a bare flush draw: 9 hearts, less the two that pair the board (8h, 2h) = 7 of 44.
    const [draw, set] = equity([parseCards('Ah Kh'), parseCards('9c 9d')], parseCards('9h 5h 8c 2s'));
    expect(draw).toBeCloseTo(7 / 44, 12);
    expect(set).toBeCloseTo(37 / 44, 12);
  });
  it('adds up to 1 with three players', () => {
    const shares = equity([parseCards('Ah Kh'), parseCards('9c 9d'), parseCards('7s 6s')], parseCards('9h 5h 8c'));
    expect(shares.reduce((a, b) => a + b)).toBeCloseTo(1, 12);
  });
  it('rejects the same card twice', () => {
    expect(() => equity([parseCards('Ah Kh'), parseCards('Ah Kd')])).toThrow();
  });
});

describe('9-out flush draw', () => {
  it('hits about 35.0% from flop to river and 19.6% from turn to river', () => {
    within(chanceToHit(9, 47, 2), 35.0, 0.05);
    within(chanceToHit(9, 46, 1), 19.6, 0.05);
  });
  it('agrees with dealing out every turn and river', () => {
    // No straight flush is possible here, so every made flush counts as 'flush'.
    const known = parseCards('Ah Kh 9h 7h 2c');
    let hits = 0;
    let total = 0;
    for (let turn = 0; turn < 52; turn++)
      for (let river = turn + 1; river < 52; river++) {
        if (known.includes(turn) || known.includes(river)) continue;
        total++;
        if (categoryOf(evaluate([...known, turn, river])) === 'flush') hits++;
      }
    expect(hits / total).toBeCloseTo(chanceToHit(9, 47, 2), 12);
  });
});

describe('pot odds', () => {
  it('calling 50 into a pot of 100 plus a 50 bet needs 25%', () => {
    expect(requiredEquity({ toCall: 50, pot: 100 + 50 })).toBe(0.25);
  });
});
