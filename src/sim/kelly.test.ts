import { describe, expect, it } from 'vitest';
import { growthPerHand, kellyLength, kellyShare, timesKelly, typicalGrowth } from './kelly';
import { playSessions, poolOf } from './sessions';

const EV = 0.02;
const SD = 2;

describe('Kelly sizing', () => {
  it('is the edge divided by the swing squared, and nothing without an edge', () => {
    expect(kellyShare(EV, SD)).toBeCloseTo(0.005);
    expect(kellyShare(-0.01, SD)).toBeNull();
    expect(kellyShare(0, SD)).toBeNull();
  });
  it('growth rises to full Kelly, is zero at twice Kelly and negative past it', () => {
    const g = (k: number) => growthPerHand(EV, SD, k);
    expect(g(0.5)).toBeGreaterThan(0);
    expect(g(1)).toBeGreaterThan(g(0.5));
    expect(g(1)).toBeGreaterThan(g(1.5));
    expect(g(2)).toBeCloseTo(0);
    expect(g(3)).toBeLessThan(0);
    // Half Kelly keeps three quarters of the growth.
    expect(g(0.5) / g(1)).toBeCloseTo(0.75);
  });
  it('says how many times Kelly a bankroll is betting', () => {
    expect(timesKelly(EV, SD, 200)).toBeCloseTo(1); // Kelly is 1/200 of the bankroll
    expect(timesKelly(EV, SD, 100)).toBeCloseTo(2);
    expect(timesKelly(-1, SD, 100)).toBeNull();
  });
  it('keeps the session length sensible', () => {
    expect(kellyLength(0.0001, 2)).toBe(300_000);
    expect(kellyLength(1, 2)).toBe(50_000);
  });
});

describe('sessions with bets resized to the bankroll', () => {
  // A coin that wins 53% of the time: EV 0.06, SD about 1.
  const coin = poolOf(
    Array.from({ length: 10_000 }, (_, i) => (i % 100 < 53 ? 1 : -1)),
    1,
  );
  const share = kellyShare(0.06, Math.sqrt(1 - 0.06 ** 2))!;
  const run = (k: number) =>
    playSessions(coin, { sessions: 400, drawn: 1, length: 2_000, bankroll: 100, points: 20, seed: 5, betShare: share * k });

  it('match the formula: the middle session grows most at full Kelly and shrinks past twice Kelly', () => {
    const [half, full, triple] = [run(0.5), run(1), run(3)].map((p) => p.median.at(-1)! / 100);
    expect(full).toBeGreaterThan(half);
    expect(half).toBeGreaterThan(1);
    expect(triple).toBeLessThan(0.2);
    // log growth of 3.6 over the session, give or take the luck of 400 sessions
    const predicted = Math.log(typicalGrowth(0.06, Math.sqrt(1 - 0.06 ** 2), 1, 2_000));
    expect(Math.abs(Math.log(full) - predicted)).toBeLessThan(0.5);
  });
  it('count a session as broke once 95% is gone', () => {
    expect(run(0.5).summary.broke).toBeLessThan(0.02);
    expect(run(3).summary.broke).toBeGreaterThan(0.5);
  });
});
