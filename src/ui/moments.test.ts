import { describe, expect, it } from 'vitest';
import { cards } from '../engine/__tests__/helpers';
import { dealerLine, type DealerEvent } from './dealerTalk';
import { nextStreak, slowReveal, warmth } from './moments';

describe('slow reveal', () => {
  const [ten, six, ace] = cards('K', '6', 'A');
  const base = { normalSpeed: true, up: six, bet: 10, minBet: 10, outcomes: ['win' as const] };
  it('is only for a big bet, whatever the dealer shows', () => {
    expect(slowReveal(base)).toBe(false);
    expect(slowReveal({ ...base, bet: 90 })).toBe(false);
    expect(slowReveal({ ...base, bet: 100 })).toBe(true);
    expect(slowReveal({ ...base, up: ten })).toBe(false);
    expect(slowReveal({ ...base, up: ace })).toBe(false);
  });
  it('never when nothing rides on it, or with fast animations', () => {
    expect(slowReveal({ ...base, bet: 200, outcomes: ['bust'] })).toBe(false);
    expect(slowReveal({ ...base, bet: 200, outcomes: ['bust', 'lose'] })).toBe(true);
    expect(slowReveal({ ...base, bet: 200, normalSpeed: false })).toBe(false);
  });
});

describe('win streaks', () => {
  it('count wins up, start again after a loss, and ignore a tie', () => {
    let s = 0;
    for (const net of [10, 15, 0, 10]) s = nextStreak(s, net);
    expect(s).toBe(3);
    expect(nextStreak(s, -10)).toBe(-1);
    expect(nextStreak(-4, 10)).toBe(1);
  });
  it('warm the lights from the second win, up to a limit', () => {
    expect([-3, 0, 1].map(warmth)).toEqual([0, 0, 0]);
    expect(warmth(2)).toBeGreaterThan(0);
    expect(warmth(50)).toBe(1);
  });
});

describe('table talk', () => {
  const events: DealerEvent[] = [
    { kind: 'deal', bet: 10, minBet: 10, streak: 0 },
    { kind: 'deal', bet: 500, minBet: 10, streak: 0 },
    { kind: 'insurance' },
    { kind: 'shuffle' },
    { kind: 'hit', cards: cards('10', '6') },
    { kind: 'hit', cards: cards('10', '6', '9') },
    { kind: 'stand' },
    { kind: 'double' },
    { kind: 'split', card: cards('8')[0] },
    { kind: 'surrender' },
    ...(['blackjack', 'win', 'bust', 'lose', 'push'] as const).map((feeling) => ({
      kind: 'result' as const,
      feeling,
      dealer: cards('10', '9'),
      streak: 0,
    })),
  ];
  const everyLine = events.flatMap((e) => Array.from({ length: 6 }, (_, i) => dealerLine(e, (n) => i % n)));

  it('calls totals and results', () => {
    expect(dealerLine({ kind: 'hit', cards: cards('10', '6') })).toBe('16.');
    expect(dealerLine({ kind: 'hit', cards: cards('A', '6') })).toBe('Soft 17.');
    expect(dealerLine({ kind: 'split', card: cards('A')[0] })).toBe('Splitting the aces.');
    expect(dealerLine({ kind: 'result', feeling: 'lose', dealer: cards('10', '9'), streak: 0 }, () => 0)).toBe('Dealer has 19.');
    expect(dealerLine({ kind: 'result', feeling: 'win', dealer: cards('10', '9'), streak: 4 }, () => 0)).toBe(
      'That’s 4 in a row!',
    );
  });
  it('never judges a play, and keeps it short', () => {
    for (const line of everyLine) {
      if (line === null) continue;
      expect(line).not.toMatch(/should|mistake|wrong|strategy|brave|bad|smart|book|^good\.$/i);
      expect(line.length).toBeLessThan(40);
    }
  });
});
