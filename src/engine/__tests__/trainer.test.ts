import { describe, expect, it } from 'vitest';
import type { Card, Rank } from '../cards';
import {
  addToScore,
  checkBet,
  EMPTY_SCORE,
  findDeviation,
  percentCorrect,
  recommendedUnits,
  reviewHand,
  topMistakes,
  type Action,
  type Decision,
} from '../strategy';
import { DEFAULT_RULES } from '../rules';

const c = (rank: Rank): Card => ({ rank, suit: 'spades' });
const rules = DEFAULT_RULES; // 6 decks, S17, double after split, 10-500
const ramp = { unit: 10, maxUnits: 8 };

function decision(cards: Rank[], up: Rank, action: Action, trueCount: number | null = null, canDouble = true): Decision {
  const hand = cards.map(c);
  const canSplit = cards.length === 2 && cards[0] === cards[1];
  return { cards: hand, dealerUp: c(up), action, canDouble: canDouble && cards.length === 2, canSplit, trueCount };
}

const review = (decisions: Decision[], bet = 10, startTrueCount: number | null = null) =>
  reviewHand({ rules, decisions, bet, startTrueCount, ramp });

describe('bet ramp', () => {
  it('gives the right units at true counts −1, +1, +2, +4, +8', () => {
    expect(recommendedUnits(-1, 8)).toBe(1);
    expect(recommendedUnits(1, 8)).toBe(1);
    expect(recommendedUnits(2, 8)).toBe(1);
    expect(recommendedUnits(4, 8)).toBe(3);
    expect(recommendedUnits(8, 8)).toBe(7);
  });

  it('stops at the maximum spread, and rounds the true count down', () => {
    expect(recommendedUnits(12, 8)).toBe(8);
    expect(recommendedUnits(8, 4)).toBe(4);
    expect(recommendedUnits(3.9, 8)).toBe(2); // +3.9 counts as +3
  });

  it('judges a bet as under, right or over', () => {
    expect(checkBet(10, 3, ramp, rules)).toMatchObject({ units: 2, recommended: 20, verdict: 'under' });
    expect(checkBet(20, 3, ramp, rules)).toMatchObject({ verdict: 'right' });
    expect(checkBet(25, 3, ramp, rules)).toMatchObject({ verdict: 'right' }); // within 25%
    expect(checkBet(50, 3, ramp, rules)).toMatchObject({ verdict: 'over' });
  });

  it('a custom unit, kept within the table limits', () => {
    expect(checkBet(100, 9, { unit: 25, maxUnits: 8 }, rules).recommended).toBe(200); // 8 units of 25
    expect(checkBet(500, 9, { unit: 100, maxUnits: 8 }, rules).recommended).toBe(500); // table max
  });
});

describe('count plays (Illustrious 18)', () => {
  const hand = (total: number, up: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10, extra = {}) => ({
    kind: 'hand' as const,
    total,
    soft: false,
    pairValue: null,
    up,
    canDouble: true,
    canSplit: false,
    ...extra,
  });

  it('insurance at true count +3', () => {
    expect(findDeviation(rules, { kind: 'insurance' }, 'no-insurance', 3)?.play).toBe('insurance');
    expect(findDeviation(rules, { kind: 'insurance' }, 'no-insurance', 2.9)?.play).toBe('no-insurance');
  });

  it('stand 16 vs 10 at true count 0 or higher', () => {
    expect(findDeviation(rules, hand(16, 10), 'hit', 0)?.play).toBe('stand');
    expect(findDeviation(rules, hand(16, 10), 'hit', -0.5)?.play).toBe('hit');
  });

  it("doesn't treat 8,8 vs 10 (a split) as 16 vs 10", () => {
    expect(findDeviation(rules, hand(16, 10, { pairValue: 8, canSplit: true }), 'split', 5)).toBeNull();
  });

  it('split tens vs 6 only at +4', () => {
    const tens = hand(20, 6, { pairValue: 10, canSplit: true });
    expect(findDeviation(rules, tens, 'stand', 4)?.play).toBe('split');
    expect(findDeviation(rules, tens, 'stand', 3)?.play).toBe('stand');
  });

  it('11 vs ace: an S17 index only (H17 basic strategy already doubles)', () => {
    expect(findDeviation(rules, hand(11, 1), 'hit', 1)?.play).toBe('double');
    expect(findDeviation({ ...rules, dealerHitsSoft17: true }, hand(11, 1), 'double', 0)).toBeNull();
  });
});

describe('hand review', () => {
  it('a perfect hand', () => {
    const r = review([decision(['10', '2'], '4', 'stand')]);
    expect(r.perfect).toBe(true);
    expect(r.mistakes).toEqual([]);
  });

  it('a mistake says what you did, the right play and why', () => {
    const r = review([decision(['10', '2'], '4', 'hit')]);
    expect(r.perfect).toBe(false);
    expect(r.mistakes[0].text).toBe(
      'You hit 12 vs dealer 4. Correct: Stand. Dealer busts often showing a 4; don’t risk busting yourself.',
    );
    expect(r.mistakes[0].mistake).toBe('Hit 12 vs 4 (should Stand)');
  });

  it('checks every decision in the hand, including after a split and insurance', () => {
    const r = review([
      decision(['A', '10'], 'A', 'insurance'), // never insure without a count
      decision(['8', '8'], '10', 'split'),
      decision(['8', '3'], '10', 'double'),
      decision(['8', '5'], '10', 'stand'), // should hit 13 vs 10
    ]);
    expect(r.decisions).toBe(4);
    expect(r.correctDecisions).toBe(2);
    expect(r.mistakes.map((m) => m.mistake)).toEqual([
      'Take insurance (should No insurance)',
      'Stand 13 vs 10 (should Hit)',
    ]);
  });

  it('with the count on, flags count plays separately', () => {
    // 16 vs 10 at +2: count play is to stand. Hitting (basic) is a missed count play.
    const missed = review([decision(['10', '6'], '10', 'hit', 2)], 10, 2);
    expect(missed.mistakes).toEqual([]);
    expect(missed.countPlays[0]).toMatchObject({ ok: false });
    expect(missed.countPlays[0].text).toContain('Count play: Stand at true count +2 (16 vs 10: index 0)');

    const made = review([decision(['10', '6'], '10', 'stand', 2)], 10, 2);
    expect(made.perfect).toBe(true);
    expect(made.countPlays[0].ok).toBe(true);
  });

  it("with the count off, standing on 16 vs 10 is a basic-strategy mistake", () => {
    const r = review([decision(['10', '6'], '10', 'stand')]);
    expect(r.mistakes[0].text).toContain('Correct: Hit');
    expect(r.countPlays).toEqual([]);
    expect(r.countChecked).toBe(false);
  });

  it('judges the bet from the true count at the start of the hand', () => {
    const r = review([decision(['10', '2'], '4', 'stand', 3)], 10, 3);
    expect(r.bet.text).toBe('True count +3 → recommended bet 20 (2 units). You bet 10: under-bet.');
  });

  it("says so when the count was off and the bet can't be judged", () => {
    const r = review([], 10, null);
    expect(r.bet.judged).toBe(false);
    expect(r.bet.text).toContain('count was off');
  });
});

describe('session score', () => {
  it('adds up decisions, bets and the most common mistakes', () => {
    let score = EMPTY_SCORE;
    score = addToScore(score, review([decision(['10', '2'], '4', 'hit')], 20, 3)); // wrong play, right bet
    score = addToScore(score, review([decision(['10', '2'], '4', 'hit'), decision(['9', '2'], '6', 'double')], 10, 3));
    score = addToScore(score, review([decision(['10', '6'], '10', 'stand')], 10, null)); // count off
    expect(score).toMatchObject({ decisions: 4, correctDecisions: 1, bets: 2, correctBets: 1 });
    expect(percentCorrect(score.correctDecisions, score.decisions)).toBe(25);
    expect(topMistakes(score)).toEqual([
      { label: 'Hit 12 vs 4 (should Stand)', count: 2 },
      { label: 'Stand 16 vs 10 (should Hit)', count: 1 },
    ]);
  });

  it('no percentage before anything is scored', () => {
    expect(percentCorrect(0, 0)).toBeNull();
  });
});
