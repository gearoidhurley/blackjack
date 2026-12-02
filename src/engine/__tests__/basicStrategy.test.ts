import { describe, expect, it } from 'vitest';
import {
  basicPlay,
  strategyChart,
  type CardValue,
  type ChartCell,
  type StrategyRules,
} from '../strategy/basicStrategy';

const S17: StrategyRules = { numDecks: 6, dealerHitsSoft17: false, doubleAfterSplit: true };
const H17: StrategyRules = { ...S17, dealerHitsSoft17: true };
const NO_DAS: StrategyRules = { ...S17, doubleAfterSplit: false };
const ONE_DECK: StrategyRules = { ...S17, numDecks: 1 };

const ALL = { canDouble: true, canSplit: true };
const play = (rules: StrategyRules, cards: CardValue[], up: CardValue, options = ALL) =>
  basicPlay(rules, { cards, up }, options);

// The published 4-8 deck chart: dealer stands on soft 17, double after split,
// no surrender. Columns: dealer 2 3 4 5 6 7 8 9 10 A.
const row = (text: string) => text.trim().split(/\s+/) as ChartCell[];
const PUBLISHED_6D_S17: { hard: Record<number, string>; soft: Record<number, string>; pairs: Record<number, string> } = {
  hard: {
    5: 'H H H H H H H H H H',
    8: 'H H H H H H H H H H',
    9: 'H D D D D H H H H H',
    10: 'D D D D D D D D H H',
    11: 'D D D D D D D D D H',
    12: 'H H S S S H H H H H',
    13: 'S S S S S H H H H H',
    14: 'S S S S S H H H H H',
    15: 'S S S S S H H H H H',
    16: 'S S S S S H H H H H',
    17: 'S S S S S S S S S S',
    20: 'S S S S S S S S S S',
  },
  soft: {
    13: 'H H H D D H H H H H', // A,2
    14: 'H H H D D H H H H H', // A,3
    15: 'H H D D D H H H H H', // A,4
    16: 'H H D D D H H H H H', // A,5
    17: 'H D D D D H H H H H', // A,6
    18: 'S Ds Ds Ds Ds S S H H H', // A,7
    19: 'S S S S S S S S S S', // A,8
    20: 'S S S S S S S S S S', // A,9
  },
  pairs: {
    1: 'P P P P P P P P P P',
    2: 'P P P P P P H H H H',
    3: 'P P P P P P H H H H',
    4: 'H H H P P H H H H H',
    5: 'D D D D D D D D H H',
    6: 'P P P P P H H H H H',
    7: 'P P P P P P H H H H',
    8: 'P P P P P P P P P P',
    9: 'P P P P P S P P S S',
    10: 'S S S S S S S S S S',
  },
};

describe('basic strategy worked out from the rules (6 decks, S17, double after split)', () => {
  it('known hands', () => {
    expect(play(S17, [10, 6], 10)).toBe('hit'); // 16 vs 10: hit
    expect(play(S17, [6, 5], 10)).toBe('double'); // 11 vs 10: double
    expect(play(S17, [1, 7], 9)).toBe('hit'); // A,7 vs 9: hit
    expect(play(S17, [8, 8], 10)).toBe('split'); // 8,8 vs 10: split
    expect(play(S17, [10, 2], 4)).toBe('stand'); // 12 vs 4: stand
    expect(play(S17, [10, 2], 3)).toBe('hit'); // 12 vs 3: hit
    expect(play(S17, [1, 1], 1)).toBe('split'); // aces: always split
    expect(play(S17, [10, 10], 6)).toBe('stand'); // never split tens
    expect(play(S17, [9, 9], 7)).toBe('stand'); // 9,9 vs 7: stand (18 beats the dealer's likely 17)
    expect(play(S17, [5, 5], 9)).toBe('double'); // 5,5 is played as 10
  });

  it('matches the published chart, cell by cell', () => {
    const chart = strategyChart(S17);
    for (const [kind, rows] of Object.entries(PUBLISHED_6D_S17) as [keyof typeof PUBLISHED_6D_S17, Record<number, string>][]) {
      for (const [total, text] of Object.entries(rows)) {
        expect(chart[kind][Number(total)], `${kind} ${total}`).toEqual(row(text));
      }
    }
  });

  it('when you can no longer double, falls back to hit (or stand for Ds)', () => {
    const noDouble = { canDouble: false, canSplit: false };
    expect(play(S17, [5, 3, 3], 10, noDouble)).toBe('hit'); // 11 made of three cards
    expect(play(S17, [1, 7], 4, noDouble)).toBe('stand'); // soft 18 vs 4: "Ds"
    expect(play(S17, [1, 3, 4], 4, noDouble)).toBe('stand'); // soft 18 in three cards vs 4
    expect(play(S17, [1, 2, 4], 4, noDouble)).toBe('hit'); // soft 17 vs 4: "D", so hit
  });

  it('three-card hands use the same total', () => {
    expect(play(S17, [5, 4, 7], 10, { canDouble: false, canSplit: false })).toBe('hit'); // 16 vs 10
    expect(play(S17, [5, 4, 4], 4, { canDouble: false, canSplit: false })).toBe('stand'); // 13 vs 4
    expect(play(S17, [2, 2, 1, 3], 9, { canDouble: false, canSplit: false })).toBe('hit'); // soft 18 vs 9
  });
});

describe('the chart changes with the rules', () => {
  it('dealer hits soft 17 (H17): more doubles', () => {
    expect(play(S17, [6, 5], 1)).toBe('hit');
    expect(play(H17, [6, 5], 1)).toBe('double'); // 11 vs ace
    expect(play(S17, [1, 7], 2)).toBe('stand');
    expect(play(H17, [1, 7], 2)).toBe('double'); // A,7 vs 2
    expect(play(S17, [1, 8], 6)).toBe('stand');
    expect(play(H17, [1, 8], 6)).toBe('double'); // A,8 vs 6
  });

  it('no double after split: fewer splits of small pairs', () => {
    expect(play(S17, [4, 4], 5)).toBe('split');
    expect(play(NO_DAS, [4, 4], 5)).toBe('hit');
    expect(play(S17, [2, 2], 2)).toBe('split');
    expect(play(NO_DAS, [2, 2], 2)).toBe('hit');
    expect(play(S17, [6, 6], 2)).toBe('split');
    expect(play(NO_DAS, [6, 6], 2)).toBe('hit');
    expect(play(NO_DAS, [8, 8], 10)).toBe('split'); // 8s still always split
  });

  it('a single deck: the cards you see matter more, so more doubles', () => {
    expect(play(S17, [4, 5], 2)).toBe('hit');
    expect(play(ONE_DECK, [4, 5], 2)).toBe('double'); // 9 vs 2
    expect(play(ONE_DECK, [6, 5], 1)).toBe('double'); // 11 vs ace
    expect(play(ONE_DECK, [5, 3], 6)).toBe('double'); // 8 vs 6
  });
});
