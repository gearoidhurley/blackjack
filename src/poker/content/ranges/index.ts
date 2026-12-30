// The preflop charts, and simple questions about them. The data comes from
// charts.json; sources/README.md says where that came from.
import { RANKS } from '../../engine/cards';
import { handClassCombos } from '../../engine/equity';
import data from './charts.json';

export type Position = 'UTG' | 'HJ' | 'CO' | 'BTN' | 'SB' | 'BB';
/** In the order they act before the flop. */
export const POSITIONS: readonly Position[] = ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'];

export type PreflopAction = 'fold' | 'call' | 'raise';

export interface Chart {
  id: string;
  hero: Position;
  /** Who raised, or null when everyone folded to the hero. */
  villain: Position | null;
  /** All amounts are in big blinds. */
  villainRaise: number | null;
  raiseTo: number;
  pot: number;
  toCall: number;
  /** The source chart only lets the button and big blind call a raise. */
  canCall: boolean;
  /** How often each hand calls and raises, from 0 to 1. Missing hands always fold. */
  hands: Record<string, number[]>;
  /** Opening hands only: the hands a second chart raises. */
  secondChart: string[] | null;
}

export const CHARTS = data as Chart[];
export const OPEN_CHARTS = CHARTS.filter((c) => !c.villain);
export const FACING_CHARTS = CHARTS.filter((c) => c.villain);

export function chartById(id: string): Chart {
  const chart = CHARTS.find((c) => c.id === id);
  if (!chart) throw new Error(`No chart called "${id}"`);
  return chart;
}

/** The usual 13 by 13 grid: pairs on the diagonal, suited hands above it, offsuit below. */
export const HAND_GRID: readonly (readonly string[])[] = [...RANKS]
  .reverse()
  .map((row, r, ranks) => ranks.map((column, c) => (r === c ? row + column : r < c ? `${row}${column}s` : `${column}${row}o`)));
export const HAND_CLASSES: readonly string[] = HAND_GRID.flat();

/** How often the main chart takes an action, from 0 to 1. */
export function frequency(chart: Chart, hand: string, action: PreflopAction): number {
  const [call, raise] = chart.hands[hand] ?? [0, 0];
  return action === 'call' ? call : action === 'raise' ? raise : 1 - call - raise;
}

export function actionsIn(chart: Chart): PreflopAction[] {
  return chart.canCall ? ['fold', 'call', 'raise'] : ['fold', 'raise'];
}

/**
 * The actions the charts themselves take. A chart that mixes two actions is
 * saying they are worth about the same. When two charts disagree, both count.
 */
export function chartActions(chart: Chart, hand: string): PreflopAction[] {
  return actionsIn(chart).filter((action) => {
    if (frequency(chart, hand, action) > 0) return true;
    if (!chart.secondChart || action === 'call') return false;
    return chart.secondChart.includes(hand) === (action === 'raise');
  });
}

/** The hands above, below, left and right of a hand in the grid. */
export function neighbours(hand: string): string[] {
  const index = HAND_CLASSES.indexOf(hand);
  const [row, column] = [Math.floor(index / 13), index % 13];
  return [
    HAND_GRID[row - 1]?.[column],
    HAND_GRID[row + 1]?.[column],
    HAND_GRID[row][column - 1],
    HAND_GRID[row][column + 1],
  ].filter((other) => other !== undefined);
}

/**
 * Every action the drill accepts: what the charts do, plus calling instead of
 * 3-betting (or the other way round) next to a hand that does. The chart is an
 * approximation, and that border is too blurred to call one side a mistake.
 * Folding a hand worth playing, or playing one worth folding, is still wrong.
 */
export function fineActions(chart: Chart, hand: string): PreflopAction[] {
  const own = chartActions(chart, hand);
  const plays = own.filter((action) => action !== 'fold');
  if (!chart.canCall || plays.length !== 1) return own;
  const other = plays[0] === 'call' ? 'raise' : 'call';
  if (!neighbours(hand).some((next) => frequency(chart, next, other) > 0)) return own;
  return actionsIn(chart).filter((action) => action === other || own.includes(action));
}

const COMBOS = new Map(HAND_CLASSES.map((hand) => [hand, handClassCombos(hand).length]));

/** Share of all 1,326 starting hands that take an action in the main chart, from 0 to 1. */
export function shareOfHands(chart: Chart, action: PreflopAction): number {
  return HAND_CLASSES.reduce((sum, hand) => sum + COMBOS.get(hand)! * frequency(chart, hand, action), 0) / 1326;
}

/** Share of all starting hands the second chart raises, or null if there isn't one. */
export function secondChartShare(chart: Chart): number | null {
  return chart.secondChart && chart.secondChart.reduce((sum, hand) => sum + COMBOS.get(hand)!, 0) / 1326;
}
