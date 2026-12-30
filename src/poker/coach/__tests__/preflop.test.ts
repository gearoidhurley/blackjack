import { describe, expect, it } from 'vitest';
import { actionsIn, chartById, CHARTS, HAND_CLASSES } from '../../content/ranges';
import { gradePreflop } from '../preflop';

const grade = (chart: string, hand: string, action: 'fold' | 'call' | 'raise') => gradePreflop(chartById(chart), hand, action);

describe('grading opening hands', () => {
  it('knows clear raises and clear folds', () => {
    expect(grade('UTG-open', 'AA', 'raise').right).toBe(true);
    expect(grade('UTG-open', 'AA', 'fold').right).toBe(false);
    expect(grade('UTG-open', '72o', 'fold').right).toBe(true);
    expect(grade('UTG-open', '72o', 'raise').right).toBe(false);
  });
  it('accepts both when the charts disagree', () => {
    // 76s on the button: one chart folds it, the other raises it.
    expect(grade('BTN-open', '76s', 'raise').right).toBe(true);
    expect(grade('BTN-open', '76s', 'fold').right).toBe(true);
    expect(grade('BTN-open', '76s', 'fold').reason).toBe(
      'This one is close: from the button, one chart always folds 76s and the other always raises it.',
    );
  });
  it('explains with numbers from the charts', () => {
    expect(grade('UTG-open', 'K7s', 'raise').reason).toBe(
      'Both charts fold K7s from under the gun, where they open 14 to 18% of hands. The weakest suited king-high hand that is a clear open there is K9s.',
    );
  });
});

describe('grading against a raise', () => {
  it('knows clear answers', () => {
    expect(grade('BB-vs-BTN', 'AA', 'raise').right).toBe(true);
    expect(grade('BB-vs-BTN', 'AA', 'fold').right).toBe(false);
    expect(grade('HJ-vs-UTG', '72o', 'fold').right).toBe(true);
  });
  it('accepts every action the chart mixes', () => {
    // SB vs BTN: KJo 3-bets 75% and folds 25%.
    expect(grade('SB-vs-BTN', 'KJo', 'raise').right).toBe(true);
    expect(grade('SB-vs-BTN', 'KJo', 'fold').right).toBe(true);
    expect(grade('SB-vs-BTN', 'KJo', 'fold').reason).toBe(
      'This one is close: with KJo the chart 3-bets 75% and folds 25% of the time. Against this raise it plays only 16% of hands, all as 3-bets.',
    );
  });
  it('accepts a call next to a 3-bet, but never a fold', () => {
    // BB vs BTN: the chart 3-bets T9o but calls J9o, right above it.
    expect(grade('BB-vs-BTN', 'T9o', 'raise').right).toBe(true);
    expect(grade('BB-vs-BTN', 'T9o', 'call').right).toBe(true);
    expect(grade('BB-vs-BTN', 'T9o', 'fold').right).toBe(false);
    expect(grade('BB-vs-BTN', 'T9o', 'call').reason).toBe(
      'The chart always 3-bets T9o here. It calls hands right next to it, so calling is fine too.',
    );
    // Aces are nowhere near a call.
    expect(grade('BB-vs-BTN', 'AA', 'call').right).toBe(false);
  });
  it('gives the pot odds where calling is possible', () => {
    // 1.5bb more into the button's 2.5bb and the blinds' 1.5bb.
    expect(grade('BB-vs-BTN', '72o', 'call').reason).toBe(
      'The chart always folds 72o here. Calling costs 1.5bb to win 4bb, so it needs 27% equity, before any later betting.',
    );
  });
});

it('explains every spot in at most two clean sentences', () => {
  for (const chart of CHARTS)
    for (const hand of HAND_CLASSES)
      for (const action of actionsIn(chart)) {
        const { reason, fine, right } = gradePreflop(chart, hand, action);
        expect(right).toBe(fine.includes(action));
        expect(reason).not.toMatch(/undefined|NaN|null/);
        expect(reason.split(/\. /).length).toBeLessThanOrEqual(2);
      }
});
