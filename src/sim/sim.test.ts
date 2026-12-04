import { describe, expect, it } from 'vitest';
import { basicPlay, doubleTotalAllowed, EMPTY_SCORE, representativeCards, type CardValue, type StrategyRules } from '../engine';
import { habitsFrom, mistakeRate, parseMistake } from './playLikeMe';
import { bankrollForRisk, riskOfRuin } from './risk';
import { ruleVariants } from './ruleComparison';
import { loadStrategies, saveStrategies, STRATEGIES_KEY } from './savedStrategies';
import { chartPlay, pairedMargin95, simulate, unitsToBet, type SimConfig, type SimRules } from './simulate';
import {
  basicStrategy,
  cellKey,
  cellOptions,
  changedCells,
  countPlaysFor,
  effectiveChart,
  HARD_ROWS,
  newStrategy,
  nextCell,
  PAIR_ROWS,
  SOFT_ROWS,
  UP_CARDS,
  type PlayerStrategy,
} from './strategy';

const VEGAS: SimRules = {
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

const config = (patch: Partial<SimConfig> = {}): SimConfig => ({
  rules: VEGAS,
  hands: 100_000,
  seed: 42,
  strategy: basicStrategy(),
  mode: 'flat',
  maxUnits: 8,
  ...patch,
});

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}

describe('house edge', () => {
  it('6 decks, S17, DAS, 3:2: about the published 0.4-0.5% house edge', () => {
    const r = simulate(config({ hands: 1_000_000, seed: 2026 }));
    expect(r.hands).toBe(1_000_000);
    // 1M hands: the 95% range is about ±0.23%, so this window is safe but still meaningful.
    expect(r.edge).toBeGreaterThan(-0.009);
    expect(r.edge).toBeLessThan(-0.0005);
    expect(r.edgeMargin95).toBeGreaterThan(0.001);
    expect(r.edgeMargin95).toBeLessThan(0.004);
    // Blackjack's swing per hand is about 1.15 bets.
    expect(r.sdPerHand).toBeGreaterThan(1.1);
    expect(r.sdPerHand).toBeLessThan(1.2);
    expect(r.averageBet).toBe(1);
    expect(r.histogram.counts.reduce((a, b) => a + b, 0)).toBe(10_000);
  }, 30_000);

  it('gives exactly the same result for the same seed', () => {
    const a = simulate(config());
    const b = simulate(config());
    expect(b).toEqual(a);
    expect(simulate(config({ seed: 43 })).net).not.toBe(a.net);
  });

  it('6:5 blackjack costs about 1.4% (same cards, only the payout differs)', () => {
    const base = simulate(config({ hands: 300_000 }));
    const sixFive = simulate(config({ hands: 300_000, rules: { ...VEGAS, blackjackPayout: 1.2 } }));
    const change = sixFive.edge - base.edge;
    expect(change).toBeGreaterThan(-0.016);
    expect(change).toBeLessThan(-0.012);
  });

  it('counting with a bet spread beats flat betting', () => {
    const flat = simulate(config({ hands: 400_000 }));
    const counted = simulate(config({ hands: 400_000, mode: 'count' }));
    expect(counted.averageBet).toBeGreaterThan(1);
    expect(counted.edge).toBeGreaterThan(flat.edge);
  });

  it('can be stopped early', () => {
    const r = simulate(config(), (done) => done < 0.3);
    expect(r.hands).toBeLessThan(50_000);
  });
});

describe('the default chart', () => {
  const ruleSets: StrategyRules[] = [
    VEGAS,
    { ...VEGAS, dealerHitsSoft17: true, surrender: 'late', numDecks: 8 },
    { ...VEGAS, holeCard: 'none', numDecks: 2, doubleOn: '9-11' },
    {
      ...VEGAS,
      holeCard: 'none',
      originalBetsOnly: true,
      doubleAfterSplit: false,
      numDecks: 1,
    },
  ];

  it.each(ruleSets.map((r, i) => [i, r] as const))('matches the trainer’s basic strategy exactly (rules %i)', (_, rules) => {
    const chart = effectiveChart(rules, {});
    const surrender = rules.surrender === 'late';
    const check = (cards: CardValue[], up: CardValue, pair: CardValue | null, canDouble: boolean, canSurrender: boolean) => {
      const sum = cards.reduce<number>((a, b) => a + b, 0);
      const soft = cards.includes(1) && sum + 10 <= 21;
      const total = soft ? sum + 10 : sum;
      const doubleOk = canDouble && doubleTotalAllowed(rules.doubleOn, total, soft);
      const options = {
        canDouble: doubleOk,
        canSplit: pair !== null,
        canSurrender,
      };
      const ours = chartPlay(chart, {
        values: cards,
        total,
        soft,
        pair,
        up,
        ...options,
      }).play;
      expect(ours, `${cards} v ${up} ${JSON.stringify(options)}`).toBe(basicPlay(rules, { cards, up }, options));
    };
    for (const up of UP_CARDS) {
      for (const t of HARD_ROWS) {
        if (t === 20) continue; // 20 is played as 10,10 (a pair row)
        const cards = representativeCards(t, false);
        for (const canDouble of [true, false])
          for (const canSurrender of surrender ? [true, false] : [false]) check(cards, up, null, canDouble, canSurrender);
      }
      for (const t of SOFT_ROWS)
        for (const canDouble of [true, false]) check([1, (t - 11) as CardValue], up, null, canDouble, false);
      for (const v of PAIR_ROWS) {
        for (const canSurrender of surrender ? [true, false] : [false]) check([v, v], up, v, true, canSurrender);
      }
    }
  });

  it('has no changes until you make one', () => {
    expect(changedCells(VEGAS, {})).toEqual([]);
    expect(changedCells(VEGAS, { [cellKey('hard', 16, 10)]: 'H' })).toEqual([]); // that IS basic strategy
    expect(changedCells(VEGAS, { [cellKey('hard', 16, 10)]: 'S' })).toEqual(['hard 16 v 10']);
  });
});

describe('editing the chart', () => {
  it('offers only legal plays', () => {
    expect(cellOptions(VEGAS, 'hard', 16, 'H')).toEqual(['H', 'S', 'D']);
    expect(cellOptions({ ...VEGAS, surrender: 'late' }, 'hard', 16, 'Rh')).toEqual(['H', 'S', 'D', 'Rh']);
    expect(cellOptions(VEGAS, 'pair', 8, 'P')).toEqual(['H', 'S', 'D', 'P']);
    expect(cellOptions(VEGAS, 'soft', 18, 'Ds')).toEqual(['H', 'S', 'D', 'Ds']);
    // Doubling only on 10 and 11: no double on 16 or soft 18.
    expect(cellOptions({ ...VEGAS, doubleOn: '10-11' }, 'hard', 16, 'H')).toEqual(['H', 'S']);
    expect(cellOptions({ ...VEGAS, doubleOn: '10-11' }, 'soft', 18, 'S')).toEqual(['H', 'S']);
    expect(nextCell(['H', 'S', 'D'], 'D')).toBe('H');
    expect(nextCell(['H', 'S', 'D'], 'H')).toBe('S');
  });

  it('a changed cell changes the simulator’s result, and its cost is measured', () => {
    const changed: PlayerStrategy = {
      ...newStrategy('Mine', 'mine'),
      chart: { [cellKey('hard', 11, 6)]: 'H', [cellKey('hard', 12, 4)]: 'H' },
    };
    const basicChart = effectiveChart(VEGAS, {});
    const base = simulate(config());
    const mine = simulate(config({ strategy: changed, compareChart: basicChart }));
    expect(mine.net).not.toBe(base.net);
    const costs = mine.cellCosts!;
    expect(Object.keys(costs).sort()).toEqual(['hard 11 v 6', 'hard 12 v 4']);
    // Not doubling 11 v 6 costs much more per hand than hitting 12 v 4.
    expect(costs['hard 11 v 6'].cost / costs['hard 11 v 6'].times).toBeGreaterThan(0.2);
    expect(costs['hard 12 v 4'].cost).toBeGreaterThan(0);
    expect(costs['hard 12 v 4'].cost / costs['hard 12 v 4'].times).toBeLessThan(0.1);
  });
});

describe('chart changes when counting', () => {
  it('a change a count play overrides costs nothing; switch the count play off and it counts', () => {
    const chartOnly: PlayerStrategy = { ...newStrategy('Mine', 'mine'), chart: { [cellKey('hard', 16, 10)]: 'S' } };
    const compareChart = effectiveChart(VEGAS, {});
    const counted = simulate(config({ mode: 'count', strategy: chartOnly, compareChart }));
    const basic = simulate(config({ mode: 'count' }));
    // The standard 16 vs 10 count play decides that hand, so the chart change is never played.
    expect(counted.net).toBe(basic.net);
    expect(counted.cellCosts).toEqual({});
    const off: PlayerStrategy = { ...chartOnly, countPlayEdits: { '16 vs 10': { enabled: false, index: 0 } } };
    const played = simulate(config({ mode: 'count', strategy: off, compareChart }));
    expect(played.net).not.toBe(basic.net);
  });
});

describe('count plays and bets', () => {
  it('uses the standard plays with your edits, plus your own', () => {
    const mine: PlayerStrategy = {
      ...newStrategy('Mine', 'mine'),
      countPlayEdits: {
        '16 vs 10': { enabled: false, index: 0 },
        '12 vs 3': { enabled: true, index: 3 },
      },
      customCountPlays: [
        {
          id: 'c1',
          name: 'soft 19 vs 6',
          hand: { kind: 'soft', total: 19 },
          up: 6,
          index: 1,
          atOrAbove: 'double',
          below: 'chart',
          enabled: true,
          custom: true,
        },
      ],
    };
    const plays = countPlaysFor(VEGAS, mine);
    expect(plays.find((p) => p.id === '16 vs 10')!.enabled).toBe(false);
    expect(plays.find((p) => p.id === '12 vs 3')!.index).toBe(3);
    expect(plays.at(-1)!.id).toBe('c1');
  });

  it('bets by the formula or your own table, and sits out below your count', () => {
    const formula = {
      kind: 'formula' as const,
      units: [1, 1, 2, 3, 4, 5],
      sitOutBelow: null,
    };
    expect(unitsToBet(formula, 0.5, 8)).toBe(1);
    expect(unitsToBet(formula, 4.9, 8)).toBe(3);
    expect(unitsToBet(formula, 12, 8)).toBe(8);
    const table = {
      kind: 'table' as const,
      units: [1, 2, 4, 8, 8, 12],
      sitOutBelow: -1,
    };
    expect(unitsToBet(table, -0.5, 8)).toBe(1);
    expect(unitsToBet(table, -1.2, 8)).toBe(0); // rounds down to −2: sit out
    expect(unitsToBet(table, 2.5, 8)).toBe(2);
    expect(unitsToBet(table, 3, 8)).toBe(4);
    expect(unitsToBet(table, 9, 8)).toBe(12);
  });

  it('sitting out at low counts still plays the asked-for number of hands', () => {
    const wong: PlayerStrategy = {
      ...newStrategy('Wong', 'w'),
      betting: { kind: 'formula', units: [1, 1, 2, 3, 4, 5], sitOutBelow: 0 },
    };
    const r = simulate(config({ hands: 50_000, mode: 'count', strategy: wong }));
    expect(r.hands).toBe(50_000);
    expect(r.roundsSatOut).toBeGreaterThan(5_000);
  });
});

describe('risk of ruin', () => {
  it('follows the standard formula', () => {
    expect(riskOfRuin(-0.01, 1.15, 1000)).toBe(1);
    expect(riskOfRuin(0.01, 1.15, 0)).toBe(1);
    const r = riskOfRuin(0.02, 2, 100);
    expect(r).toBeCloseTo(Math.exp(-1), 10);
    const b = bankrollForRisk(0.02, 2, 0.05)!;
    expect(riskOfRuin(0.02, 2, b)).toBeCloseTo(0.05, 10);
    expect(bankrollForRisk(0, 2, 0.05)).toBeNull();
  });
});

describe('play like me', () => {
  it('keeps early rates modest and lets real data take over', () => {
    expect(mistakeRate(1, 1)).toBeCloseTo(0.2);
    expect(mistakeRate(20, 100)).toBeCloseTo(20 / 104);
    expect(mistakeRate(500, 500)).toBeGreaterThan(0.99);
  });

  it('reads trainer mistake labels', () => {
    expect(parseMistake('Hit 12 vs 4 (should Stand)', 3)).toMatchObject({
      situation: 'hard 12 v 4',
      did: 'hit',
      should: 'stand',
    });
    expect(parseMistake('Stand on soft 18 vs 9 (should Hit)', 1)).toBeNull(); // not a label the trainer writes
    expect(parseMistake('Stand soft 18 vs 9 (should Hit)', 1)).toMatchObject({
      situation: 'soft 18 v 9',
    });
    expect(parseMistake('Split 10,10 vs 6 (should Stand) · count', 2)).toMatchObject({ situation: 'pair 10 v 6', did: 'split' });
    expect(parseMistake('Stand A,A vs A (should Split)', 1)).toMatchObject({
      situation: 'pair 1 v 1',
    });
    expect(parseMistake('Take insurance 20 vs A (should No insurance)', 4)).toMatchObject({
      situation: 'insurance',
      did: 'insurance',
    });
  });

  it('turns mistakes into rates and plays worse with them', () => {
    const sample = simulate(config({ countSituations: true }));
    const score = {
      ...EMPTY_SCORE,
      decisions: 500,
      correctDecisions: 480,
      mistakes: {
        'Stand 16 vs 10 (should Hit)': 20,
        'Hit 11 vs 6 (should Double)': 3,
      },
    };
    const habits = habitsFrom(score, {
      situations: sample.situations!,
      decisions: sample.decisions,
      insuranceDecisions: sample.insuranceDecisions,
    });
    expect(habits.map((h) => h.situation)).toEqual(['hard 16 v 10', 'hard 11 v 6']);
    for (const h of habits) expect(h.rate).toBeGreaterThan(0);
    for (const h of habits) expect(h.rate).toBeLessThanOrEqual(1);
    const perfect = simulate(config({ seed: 7 }));
    const me = simulate(config({ seed: 7, habits: habits.map((h) => ({ ...h, rate: 1 })) }));
    expect(me.net).toBeLessThan(perfect.net);
  });
});

describe('saved strategies', () => {
  it('load back exactly as saved', () => {
    const storage = memoryStorage();
    const mine: PlayerStrategy = {
      ...newStrategy('Aggressive doubles', 'agg'),
      chart: { [cellKey('hard', 9, 7)]: 'D', [cellKey('soft', 19, 6)]: 'Ds' },
      countPlayEdits: { '16 vs 10': { enabled: false, index: 1 } },
      customCountPlays: [
        {
          id: 'c1',
          name: '8 vs 6',
          hand: { kind: 'hard', total: 8 },
          up: 6,
          index: 2,
          atOrAbove: 'double',
          below: 'chart',
          enabled: true,
          custom: true,
        },
      ],
      betting: { kind: 'table', units: [1, 2, 4, 8, 8, 8], sitOutBelow: -1 },
    };
    const saved = {
      strategies: [newStrategy('My strategy', 'my'), mine],
      selectedId: 'agg',
    };
    saveStrategies(saved, storage);
    expect(loadStrategies(storage)).toEqual(saved);
  });

  it('drops anything damaged instead of crashing', () => {
    const storage = memoryStorage();
    storage.setItem(
      STRATEGIES_KEY,
      JSON.stringify({
        strategies: [
          {
            id: 'ok',
            name: 'OK',
            chart: {
              'hard 16 v 10': 'S',
              'hard 99 v 10': 'S',
              'soft 18 v 9': 'X',
            },
            betting: { kind: 'table', units: [1, 2] },
          },
          { id: '', name: 'no id' },
          'junk',
          { id: 'ok', name: 'duplicate' },
        ],
        selectedId: 'missing',
      }),
    );
    const loaded = loadStrategies(storage);
    expect(loaded.strategies).toHaveLength(1);
    expect(loaded.strategies[0].chart).toEqual({ 'hard 16 v 10': 'S' });
    expect(loaded.strategies[0].betting.units).toHaveLength(6);
    expect(loaded.selectedId).toBeNull();
    storage.setItem(STRATEGIES_KEY, 'not json');
    expect(loadStrategies(storage).strategies).toEqual([]);
  });
});

describe('rule comparison', () => {
  it('changes one rule at a time', () => {
    const variants = ruleVariants(VEGAS);
    expect(variants.map((v) => v.label)).toEqual([
      'Blackjack pays 6:5 (instead of 3:2)',
      'Dealer hits soft 17 (H17)',
      'No hole card (European, ENHC)',
      'Late surrender',
      'No double after split',
      '1 deck',
      '2 decks',
      '8 decks',
      '65% of the shoe dealt',
      '85% of the shoe dealt',
    ]);
    for (const v of variants) {
      const changed = (Object.keys(VEGAS) as (keyof SimRules)[]).filter((k) => v.rules[k] !== VEGAS[k]);
      expect(changed).toHaveLength(1);
    }
  });
});

describe('comparing two runs shoe by shoe', () => {
  it('gives a much tighter range for the difference than for each edge', () => {
    const a = simulate(config({ hands: 200_000, trackShoes: true }));
    const b = simulate(config({ hands: 200_000, trackShoes: true, rules: { ...VEGAS, dealerHitsSoft17: true } }));
    const paired = pairedMargin95(b, a)!;
    expect(paired).toBeGreaterThan(0);
    expect(paired).toBeLessThan(a.edgeMargin95 / 2);
    // Only the payout differs: every shoe plays identically, so the difference is pure payout.
    const c = simulate(config({ hands: 200_000, trackShoes: true, rules: { ...VEGAS, blackjackPayout: 1.2 } }));
    expect(pairedMargin95(c, a)!).toBeLessThan(0.001);
    expect(simulate(config({ hands: 1000 })).shoeNets).toBeUndefined();
  });
});
