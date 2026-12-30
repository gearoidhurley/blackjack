import { describe, expect, it } from 'vitest';
import {
  chartById,
  CHARTS,
  FACING_CHARTS,
  fineActions,
  frequency,
  HAND_CLASSES,
  OPEN_CHARTS,
  secondChartShare,
  shareOfHands,
} from '../ranges';
import leakproof from '../ranges/sources/leakproof-6max-100bb-norake-1.0.0.json';
import simple from '../ranges/sources/simple-rfi-6max-100bb.json';

describe('preflop charts', () => {
  it('cover every seat opening, and every seat facing every earlier seat', () => {
    expect(OPEN_CHARTS.map((c) => c.id)).toEqual(['UTG-open', 'HJ-open', 'CO-open', 'BTN-open', 'SB-open']);
    expect(FACING_CHARTS).toHaveLength(15);
    expect(new Set(HAND_CLASSES).size).toBe(169);
  });

  it('match the original file, hand by hand', () => {
    const nodes = leakproof as unknown as {
      actor: string;
      line: string;
      raises: number;
      actions: string[];
      classes: Record<string, { strategy: number[] }>;
    }[];
    let checked = 0;
    for (const node of nodes.filter((n) => n.raises < 2)) {
      const chart = chartById(node.line ? `${node.actor}-vs-${node.line.split(' ')[0]}` : `${node.actor}-open`);
      for (const hand of HAND_CLASSES) {
        const { strategy } = node.classes[hand];
        const total = (start: string) => node.actions.reduce((sum, a, i) => (a.startsWith(start) ? sum + strategy[i] : sum), 0);
        expect(frequency(chart, hand, 'fold')).toBeCloseTo(total('fold'), 2);
        expect(frequency(chart, hand, 'call')).toBeCloseTo(total('call'), 6);
        expect(frequency(chart, hand, 'raise')).toBeCloseTo(total('raise') + total('allin'), 6);
        checked++;
      }
    }
    expect(checked).toBe(CHARTS.length * 169);
  });

  it('match the second opening chart', () => {
    for (const source of simple) {
      const chart = chartById(`${source.position}-open`);
      const hands = source.hands as Record<string, string>;
      for (const hand of HAND_CLASSES) expect(chart.secondChart!.includes(hand)).toBe(hands[hand] === 'raise');
      expect(secondChartShare(chart)! * 100).toBeCloseTo(source.percent, 1);
    }
  });

  // The totals published in the Leakproof README.
  it.each([
    ['UTG-open', 'raise', 18.2],
    ['HJ-open', 'raise', 22.5],
    ['CO-open', 'raise', 27.8],
    ['BTN-open', 'raise', 42.5],
    ['SB-open', 'raise', 43.7],
    ['BB-vs-BTN', 'call', 37.6],
    ['BB-vs-BTN', 'raise', 12.1],
    ['SB-vs-BTN', 'raise', 15.8],
    ['BTN-vs-CO', 'call', 5.6],
    ['BTN-vs-CO', 'raise', 12.3],
  ] as const)('%s: %s adds up to %d%% as published', (id, action, percent) => {
    expect(Math.abs(shareOfHands(chartById(id), action) * 100 - percent)).toBeLessThanOrEqual(0.051);
  });

  it('always leave at least one fine action', () => {
    for (const chart of CHARTS) for (const hand of HAND_CLASSES) expect(fineActions(chart, hand).length).toBeGreaterThan(0);
  });
});
