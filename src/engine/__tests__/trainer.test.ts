import { describe, expect, it } from 'vitest';
import type { Card, Rank } from '../cards';
import {
  addToScore,
  checkBet,
  correctPlay,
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
  const tenValue = (r: Rank) => (['J', 'Q', 'K'].includes(r) ? '10' : r);
  const canSplit = cards.length === 2 && tenValue(cards[0]) === tenValue(cards[1]);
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

describe('the correct play follows the true count at the moment of the decision', () => {
  // Same hand, different true counts: the right play changes at the index.
  const at = (cards: Rank[], up: Rank, tc: number, action: Action = 'stand') =>
    correctPlay(rules, decision(cards, up, action, tc)).correct;

  it('16 vs 10: hit below 0, stand at 0 or higher', () => {
    expect(at(['10', '6'], '10', -1)).toBe('hit');
    expect(at(['10', '6'], '10', 0)).toBe('stand');
    expect(at(['10', '6'], '10', 3)).toBe('stand');
  });

  it('15 vs 10: stand at +4', () => {
    expect(at(['10', '5'], '10', 3.9)).toBe('hit'); // +3.9 still counts as +3
    expect(at(['10', '5'], '10', 4)).toBe('stand');
  });

  it('10 vs 10 and 10 vs ace: double at +4', () => {
    expect(at(['6', '4'], '10', 3)).toBe('hit');
    expect(at(['6', '4'], '10', 4)).toBe('double');
    expect(at(['6', '4'], 'A', 3)).toBe('hit');
    expect(at(['6', '4'], 'A', 4)).toBe('double');
  });

  it('11 vs ace and 9 vs 2: double at +1', () => {
    expect(at(['6', '5'], 'A', 0)).toBe('hit');
    expect(at(['6', '5'], 'A', 1)).toBe('double');
    expect(at(['5', '4'], '2', 0)).toBe('hit');
    expect(at(['5', '4'], '2', 1)).toBe('double');
  });

  it('12 vs 3 at +2, 12 vs 2 at +3; 12 vs 4 hit below 0', () => {
    expect(at(['10', '2'], '3', 1)).toBe('hit');
    expect(at(['10', '2'], '3', 2)).toBe('stand');
    expect(at(['10', '2'], '2', 2)).toBe('hit');
    expect(at(['10', '2'], '2', 3)).toBe('stand');
    expect(at(['10', '2'], '4', 0)).toBe('stand');
    expect(at(['10', '2'], '4', -1)).toBe('hit');
  });

  it('split tens vs 5 at +5 and vs 6 at +4', () => {
    expect(at(['10', 'K'], '5', 4)).toBe('stand');
    expect(at(['10', 'K'], '5', 5)).toBe('split');
    expect(at(['10', 'K'], '6', 3)).toBe('stand');
    expect(at(['10', 'K'], '6', 4)).toBe('split');
  });

  it('insurance at +3', () => {
    expect(at(['10', '7'], 'A', 2.9, 'no-insurance')).toBe('no-insurance');
    expect(at(['10', '7'], 'A', 3, 'no-insurance')).toBe('insurance');
  });

  it('when the count is unknown, basic strategy alone', () => {
    expect(correctPlay(rules, decision(['10', '6'], '10', 'stand', null)).correct).toBe('hit');
  });
});

describe('hand review: mistakes only', () => {
  it('a perfect hand (plays and bet) has nothing to show', () => {
    const r = review([decision(['10', '2'], '4', 'stand', 0)], 10, 0);
    expect(r.mistakes).toEqual([]);
    expect(r.hasMistakes).toBe(false);
  });

  it('a basic-strategy mistake says what you did, the right play and why', () => {
    const r = review([decision(['10', '2'], '4', 'hit', 0)]);
    expect(r.hasMistakes).toBe(true);
    expect(r.mistakes[0]).toEqual({
      text: 'You hit 12 vs dealer 4. Correct: Stand. Dealer busts often showing a 4; don’t risk busting yourself.',
      mistake: 'Hit 12 vs 4 (should Stand)',
      countBased: false,
    });
  });

  it('a mistake due to the count says so', () => {
    const r = review([decision(['10', '5'], '10', 'hit', 4)]);
    expect(r.mistakes[0].text).toBe(
      'You hit 15 vs dealer 10. True count +4: correct play is Stand on 15 vs 10 (basic strategy says Hit).',
    );
    expect(r.mistakes[0].countBased).toBe(true);
  });

  it('using a count play before the count gets there is a mistake too', () => {
    const r = review([decision(['10', '6'], '10', 'stand', -2)]);
    expect(r.mistakes[0].text).toBe(
      'You stood on 16 vs dealer 10. True count −2: correct play is Hit 16 vs 10 (Stand only at true count 0 or higher).',
    );
  });

  it('insurance follows the count', () => {
    expect(review([decision(['10', '7'], 'A', 'insurance', 1)]).mistakes[0].text).toBe(
      'You took insurance. True count +1: correct play is No insurance (Take insurance only at true count +3 or higher).',
    );
    expect(review([decision(['10', '7'], 'A', 'no-insurance', 3.5)]).mistakes[0].text).toBe(
      'You turned down insurance. True count +3.5: correct play is Take insurance (basic strategy says never take it).',
    );
  });

  it('an under- or over-bet alone is enough to show the review', () => {
    const r = review([decision(['10', '2'], '4', 'stand', 3)], 10, 3);
    expect(r.mistakes).toEqual([]);
    expect(r.hasMistakes).toBe(true);
    expect(r.bet.text).toBe('True count +3 → recommended bet 20 (2 units). You bet 10: under-bet.');
  });

  it("the bet isn't judged when the count was off", () => {
    const r = review([], 10, null);
    expect(r.bet.judged).toBe(false);
    expect(r.hasMistakes).toBe(false);
  });

  it('checks every decision in a hand, including after a split and insurance', () => {
    const r = review([
      decision(['A', '10'], 'A', 'insurance', 0),
      decision(['8', '8'], '10', 'split', 0),
      decision(['8', '3'], '10', 'double', 0),
      decision(['8', '5'], '10', 'stand', 0), // should hit 13 vs 10
    ]);
    expect(r.decisions).toBe(4);
    expect(r.correctDecisions).toBe(2);
    expect(r.mistakes.map((m) => m.mistake)).toEqual([
      'Take insurance (should No insurance) · count',
      'Stand 13 vs 10 (should Hit)',
    ]);
  });
});

describe('doubles are judged on the two cards you doubled on', () => {
  const wrongDoubles: [Rank[], Rank, string][] = [
    [['10', '2'], '9', 'Hit'], // 12 vs 9
    [['10', '6'], '6', 'Stand'], // 16 vs 6
    [['A', '8'], '10', 'Stand'], // soft 19 vs 10
    [['5', '3'], '10', 'Hit'], // 8 vs 10
    [['A', '6'], '7', 'Hit'], // soft 17 vs 7
    [['7', '2'], '7', 'Hit'], // 9 vs 7
    [['6', '4'], 'A', 'Hit'], // 10 vs ace
    [['4', '4'], '5', 'Split'], // 4,4 vs 5: split, not double
  ];

  it.each(wrongDoubles)('doubling %j vs %s is flagged (correct: %s)', (cards, up, correct) => {
    const r = review([decision(cards, up, 'double', 0)]);
    expect(r.mistakes).toHaveLength(1);
    // Plain mistakes say "Correct: Hit"; count spots (9 vs 7, 10 vs ace) say "correct play is Hit ...".
    expect(r.mistakes[0].text).toMatch(new RegExp(`Correct: ${correct}|correct play is ${correct}`));
  });

  it('a double after a split is judged too (double after split allowed)', () => {
    const r = review([decision(['8', '8'], '10', 'split', 0), { ...decision(['8', '9'], '10', 'double', 0) }]);
    expect(r.mistakes.map((m) => m.mistake)).toEqual(['Double 17 vs 10 (should Stand)']);
  });

  it('right doubles are not flagged, even surprising ones', () => {
    const rightDoubles: [Rank[], Rank][] = [
      [['A', '7'], '3'], // soft 18 vs 3
      [['A', '2'], '5'], // soft 13 vs 5
      [['5', '4'], '3'], // 9 vs 3
      [['6', '4'], '9'], // 10 vs 9
      [['6', '5'], '10'], // 11 vs 10
    ];
    for (const [cards, up] of rightDoubles) expect(review([decision(cards, up, 'double', 0)]).mistakes).toEqual([]);
  });

  it('a double the count calls for is right; the same double at a low count is not', () => {
    expect(review([decision(['6', '5'], 'A', 'double', 1)]).mistakes).toEqual([]);
    expect(review([decision(['6', '5'], 'A', 'double', 0)]).mistakes[0].text).toBe(
      'You doubled 11 vs dealer ace. True count 0: correct play is Hit 11 vs ace (Double only at true count +1 or higher).',
    );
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
