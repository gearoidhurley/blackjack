import { describe, expect, it } from 'vitest';
import { seededRng } from '../engine';
import { riskOfRuin } from './risk';
import { checkpoints, percentile, playSessions, poolOf } from './sessions';
import { simulate, type SimRules } from './simulate';
import { basicStrategy } from './strategy';

/** A coin that wins 1 unit with chance p, else loses 1: average 2p − 1 per hand, swing about 1. */
function coinPool(p: number, hands = 200_000, seed = 7) {
  const rng = seededRng(seed);
  return poolOf(
    Array.from({ length: hands }, () => (rng() < p ? 1 : -1)),
    50,
  );
}

const base = { sessions: 1000, drawn: 100, points: 101, seed: 42 };

describe('possible sessions (Monte Carlo)', () => {
  it('checkpoints run from 0 to the session length', () => {
    expect(checkpoints(1000, 5)).toEqual([0, 250, 500, 750, 1000]);
    expect(checkpoints(3, 200)).toEqual([0, 1, 2, 3]);
  });

  it('percentiles interpolate between sorted values', () => {
    expect(percentile([0, 10], 0.5)).toBe(5);
    expect(percentile([1, 2, 3, 4, 5], 0.5)).toBe(3);
    expect(percentile([1, 2, 3, 4, 5], 0.95)).toBeCloseTo(4.8);
  });

  it('the median session ends close to the expected value (large run)', () => {
    const pool = coinPool(0.51); // +0.02 units a hand
    const paths = playSessions(pool, { ...base, length: 10_000, bankroll: 10_000 });
    const expected = paths.bankroll + paths.evPerHand * 10_000; // about +200
    expect(paths.evPerHand).toBeCloseTo(0.02, 2);
    // One session swings about ±100 units over 10,000 hands; the middle of 1,000 is far steadier.
    expect(Math.abs(paths.median.at(-1)! - expected)).toBeLessThan(15);
    expect(paths.summary.broke).toBe(0);
  });

  it('sessions that go broke stop at zero and stay there', () => {
    const pool = coinPool(0.48); // the house ahead: many go broke
    const paths = playSessions(pool, { ...base, length: 5_000, bankroll: 20 });
    const brokeOnes = paths.details.filter((d) => d.brokeAt !== null);
    expect(brokeOnes.length).toBeGreaterThan(50);
    paths.details.forEach((d, k) => {
      const line = paths.drawn[k];
      if (d.brokeAt === null) {
        expect(line.every((v) => v > 0)).toBe(true);
        return;
      }
      expect(d.final).toBe(0);
      expect(d.lowest).toBe(0);
      // Nothing is drawn after it went broke, and nothing below zero before.
      paths.hands.forEach((h, i) => {
        if (h > d.brokeAt!) expect(Number.isNaN(line[i])).toBe(true);
        else expect(line[i]).toBeGreaterThanOrEqual(0);
      });
    });
    // For the band, broke sessions count as 0 to the end.
    expect(paths.p5.at(-1)).toBe(0);
    expect(paths.summary.up + paths.summary.down + paths.summary.broke).toBeCloseTo(1);
  });

  it('the share that go broke roughly matches the risk-of-ruin formula', () => {
    // +0.02 a hand, swing 1, bankroll 30 units: risk = e^(−2 × 0.02 × 30) ≈ 30%.
    const pool = coinPool(0.51, 400_000);
    const paths = playSessions(pool, { ...base, sessions: 2000, length: 30_000, bankroll: 30 });
    const risk = riskOfRuin(paths.evPerHand, 1, 30);
    expect(risk).toBeGreaterThan(0.25);
    expect(risk).toBeLessThan(0.36);
    // Long sessions: nearly every ruin happens within them.
    expect(Math.abs(paths.summary.broke - risk)).toBeLessThan(0.05);
  });

  it('drawdowns: the biggest fall from a high point', () => {
    const paths = playSessions(poolOf([5, -3, 2, -6, 1]), { ...base, sessions: 1, drawn: 1, length: 5, bankroll: 10 });
    // 10 → 15 → 12 → 14 → 8 → 9: highest 15, lowest after it 8.
    expect(paths.details[0]).toEqual({ final: 9, lowest: 8, drawdown: 7, brokeAt: null });
    expect(paths.summary.worstDrawdown).toBe(7);
  });

  it('works on real blackjack hands: same pool, broke ones stop at zero, median near the expected value', () => {
    const rules: SimRules = {
      numDecks: 6,
      penetration: 0.75,
      dealerHitsSoft17: false,
      blackjackPayout: 1.5,
      doubleOn: 'any',
      doubleAfterSplit: true,
      holeCard: 'peek',
      originalBetsOnly: false,
      surrender: 'none',
    };
    const sim = simulate({
      rules,
      hands: 100_000,
      seed: 3,
      strategy: basicStrategy(),
      mode: 'flat',
      maxUnits: 8,
      collectPool: true,
    });
    const pool = sim.pool!;
    expect(pool.results.length).toBe(sim.hands);
    expect(pool.shoeStarts[0]).toBe(0);
    expect(pool.shoeStarts.length).toBeGreaterThan(1000); // about 40 hands a shoe
    expect(pool.results.reduce((a, b) => a + b, 0)).toBeCloseTo(sim.net, 0);

    const paths = playSessions(pool, { ...base, sessions: 600, length: 10_000, bankroll: 1_000 });
    const expected = 1_000 + paths.evPerHand * 10_000;
    // One session swings about ±115 units; the median of 600 is within a few units.
    expect(Math.abs(paths.median.at(-1)! - expected)).toBeLessThan(25);

    const small = playSessions(pool, { ...base, sessions: 300, length: 10_000, bankroll: 40 });
    expect(small.summary.broke).toBeGreaterThan(0.3);
    for (const d of small.details) if (d.brokeAt !== null) expect(d.final).toBe(0);
  });
});

describe('a steeper ramp to compare with', () => {
  it('doubles the top bet of the formula, or each step of a ramp table above the first', async () => {
    const { steeperRamp, basicStrategy: basic } = await import('./strategy');
    expect(steeperRamp(basic(), 8).maxUnits).toBe(16);
    const mine = { ...basic(), betting: { kind: 'table' as const, units: [1, 2, 4, 6, 8, 60], sitOutBelow: null } };
    expect(steeperRamp(mine, 8).strategy.betting.units).toEqual([1, 4, 8, 12, 16, 100]);
    expect(steeperRamp(mine, 8).maxUnits).toBe(8);
  });
});

describe('the pool of a very long simulation', () => {
  it('has a limit, so 20 million hands fit in memory', async () => {
    const { POOL_LIMIT } = await import('./simulate');
    expect(POOL_LIMIT).toBeLessThanOrEqual(5_000_000);
  });
});
