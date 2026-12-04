// Your own strategy for the simulator: a strategy chart, count plays and a
// betting plan, all editable and saved by name.
//
// The chart is stored as *changes* to basic strategy ("16 vs 10: stand"),
// not as a whole chart. Basic strategy is worked out from the table rules,
// so if you change the rules the chart underneath updates and your changes
// stay on top of it.
import {
  CARD_VALUES,
  deviationsFor,
  doubleTotalAllowed,
  strategyChart,
  type CardValue,
  type ChartCell,
  type Deviation,
  type InsurancePlay,
  type Play,
  type StrategyChart,
  type StrategyRules,
} from '../engine';

export type RowKind = 'hard' | 'soft' | 'pair';

/** Dealer up-cards in chart order: 2-10, then ace. */
export const UP_CARDS: readonly CardValue[] = [2, 3, 4, 5, 6, 7, 8, 9, 10, 1];

/** The rows of the chart, top to bottom. Hard 5-20, soft 13-20 (A,2-A,9), pairs 2,2-A,A. */
export const HARD_ROWS = [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20] as const;
export const SOFT_ROWS = [13, 14, 15, 16, 17, 18, 19, 20] as const;
export const PAIR_ROWS: readonly CardValue[] = [2, 3, 4, 5, 6, 7, 8, 9, 10, 1];

/** One chart cell's key, e.g. "hard 16 v 10", "pair 1 v 6" (aces), "soft 18 v 9". */
export const cellKey = (kind: RowKind, row: number, up: CardValue) => `${kind} ${row} v ${up}`;

export function parseCellKey(key: string): { kind: RowKind; row: number; up: CardValue } | null {
  const m = /^(hard|soft|pair) (\d+) v (\d+)$/.exec(key);
  if (!m) return null;
  const kind = m[1] as RowKind;
  const row = Number(m[2]);
  const up = Number(m[3]);
  if (!(CARD_VALUES as readonly number[]).includes(up)) return null;
  const rows: readonly number[] = kind === 'hard' ? HARD_ROWS : kind === 'soft' ? SOFT_ROWS : PAIR_ROWS;
  if (!rows.includes(row)) return null;
  return { kind, row, up: up as CardValue };
}

/** Changes to basic strategy, by cell key. */
export type ChartOverrides = Record<string, ChartCell>;

/** The basic-strategy cell for one key. */
export function basicCell(chart: StrategyChart, kind: RowKind, row: number, up: CardValue): ChartCell {
  const col = UP_CARDS.indexOf(up);
  const table = kind === 'hard' ? chart.hard : kind === 'soft' ? chart.soft : chart.pairs;
  return table[row][col];
}

/** Basic strategy with your changes on top. */
export function effectiveChart(rules: StrategyRules, overrides: ChartOverrides): StrategyChart {
  const basic = strategyChart(rules);
  const copy = (t: Record<number, ChartCell[]>) => Object.fromEntries(Object.entries(t).map(([k, v]) => [k, [...v]]));
  const chart: StrategyChart = {
    upCards: UP_CARDS,
    hard: copy(basic.hard),
    soft: copy(basic.soft),
    pairs: copy(basic.pairs),
  };
  for (const [key, value] of Object.entries(overrides)) {
    const cell = parseCellKey(key);
    if (!cell) continue;
    const table = cell.kind === 'hard' ? chart.hard : cell.kind === 'soft' ? chart.soft : chart.pairs;
    table[cell.row][UP_CARDS.indexOf(cell.up)] = value;
  }
  return chart;
}

/** Your changes that really differ from basic strategy for these rules. */
export function changedCells(rules: StrategyRules, overrides: ChartOverrides): string[] {
  const basic = strategyChart(rules);
  return Object.entries(overrides)
    .filter(([key, value]) => {
      const cell = parseCellKey(key);
      return cell !== null && basicCell(basic, cell.kind, cell.row, cell.up) !== value;
    })
    .map(([key]) => key);
}

/** The hand's two-card total for a row (for checking which doubles the table allows). */
function rowTotal(kind: RowKind, row: number): { total: number; soft: boolean } {
  if (kind === 'pair') return row === 1 ? { total: 12, soft: true } : { total: row * 2, soft: false };
  return { total: row, soft: kind === 'soft' };
}

/**
 * The plays a cell can be set to, in the order a tap cycles through them:
 * only what the table allows (doubling only on totals the rules allow,
 * splitting only pairs, surrender only with late surrender). The cell's
 * basic-strategy value is always one of them, so you can always tap back.
 */
export function cellOptions(rules: StrategyRules, kind: RowKind, row: number, basic: ChartCell): ChartCell[] {
  const { total, soft } = rowTotal(kind, row);
  const canDouble = doubleTotalAllowed(rules.doubleOn, total, soft);
  const options: ChartCell[] = ['H', 'S'];
  if (canDouble) options.push('D');
  if (canDouble && (soft || basic === 'Ds')) options.push('Ds');
  if (kind === 'pair') options.push('P');
  if (rules.surrender === 'late') options.push('Rh');
  if (!options.includes(basic)) options.push(basic);
  return options;
}

/** The next play when a cell is tapped. */
export function nextCell(options: readonly ChartCell[], current: ChartCell): ChartCell {
  const i = options.indexOf(current);
  return options[(i + 1) % options.length];
}

/** Long names for the chart key. */
export const CELL_NAME: Record<ChartCell, string> = {
  H: 'Hit',
  S: 'Stand',
  D: 'Double (otherwise hit)',
  Ds: 'Double (otherwise stand)',
  P: 'Split',
  Rh: 'Surrender (otherwise hit)',
  Rs: 'Surrender (otherwise stand)',
  Rp: 'Surrender (otherwise split)',
};

// ---------------------------------------------------------------------------
// Count plays
// ---------------------------------------------------------------------------

export type DeviationHand =
  { kind: 'hard'; total: number } | { kind: 'soft'; total: number } | { kind: 'pair'; value: CardValue } | { kind: 'insurance' };

/** One count play as you've set it up. */
export interface CountPlay {
  /** "16 vs 10", or "custom-…" for ones you added. */
  id: string;
  name: string;
  hand: DeviationHand;
  up: CardValue;
  /** True count at which the play switches (whole numbers, rounded down like the trainer). */
  index: number;
  /** The play at the index or higher. */
  atOrAbove: Play | InsurancePlay;
  /** The play below it, or "chart" = whatever your chart says. */
  below: Play | InsurancePlay | 'chart';
  enabled: boolean;
  /** You added it yourself. */
  custom: boolean;
}

const deviationId = (d: Deviation) => d.name;

/** The standard count plays (Illustrious 18, plus Fab 4 with surrender) for these rules, all switched on. */
export function standardCountPlays(rules: StrategyRules): CountPlay[] {
  return deviationsFor(rules).map((d) => ({
    id: deviationId(d),
    name: d.name,
    hand: d.hand,
    up: d.up,
    index: d.index,
    atOrAbove: d.atOrAbove,
    below: d.below,
    enabled: true,
    custom: false,
  }));
}

/** Your changes to a standard count play. */
export interface CountPlayEdit {
  enabled: boolean;
  index: number;
}

/** The count plays in use: the standard ones (with your edits) and the ones you added. */
export function countPlaysFor(
  rules: StrategyRules,
  strategy: Pick<PlayerStrategy, 'countPlayEdits' | 'customCountPlays'>,
): CountPlay[] {
  const standard = standardCountPlays(rules).map((p) => {
    const edit = strategy.countPlayEdits[p.id];
    return edit ? { ...p, enabled: edit.enabled, index: edit.index } : p;
  });
  return [...standard, ...strategy.customCountPlays];
}

// ---------------------------------------------------------------------------
// Betting
// ---------------------------------------------------------------------------

/** True counts the ramp table covers: "+1 or less", 2, 3, 4, 5, "6 or more". */
export const RAMP_COUNTS = [1, 2, 3, 4, 5, 6] as const;

export interface BetPlan {
  /** "formula": the trainer's ramp (true count − 1 units, up to the spread). "table": your own units per count. */
  kind: 'formula' | 'table';
  /** Units at each of RAMP_COUNTS (table only). */
  units: number[];
  /** Sit out (bet nothing, keep counting) when the true count is below this; null = always play. */
  sitOutBelow: number | null;
}

export const DEFAULT_BET_PLAN: BetPlan = {
  kind: 'formula',
  units: [1, 1, 2, 3, 4, 5],
  sitOutBelow: null,
};

// ---------------------------------------------------------------------------
// A whole strategy
// ---------------------------------------------------------------------------

export interface PlayerStrategy {
  id: string;
  name: string;
  chart: ChartOverrides;
  /** Edits to standard count plays, by id. */
  countPlayEdits: Record<string, CountPlayEdit>;
  customCountPlays: CountPlay[];
  betting: BetPlan;
}

export const BASIC_STRATEGY_ID = 'basic';

/** Perfect basic strategy with the standard count plays and the trainer's ramp. */
export function basicStrategy(): PlayerStrategy {
  return {
    id: BASIC_STRATEGY_ID,
    name: 'Basic strategy',
    chart: {},
    countPlayEdits: {},
    customCountPlays: [],
    betting: DEFAULT_BET_PLAN,
  };
}

/** A new strategy of your own, starting from basic strategy. */
export function newStrategy(name: string, id = `s${Date.now().toString(36)}`): PlayerStrategy {
  return { ...basicStrategy(), id, name };
}

/** Plain-English hand name: "16", "soft 18", "8,8", "A,A", "insurance". */
export function handLabel(hand: DeviationHand): string {
  switch (hand.kind) {
    case 'hard':
      return String(hand.total);
    case 'soft':
      return `soft ${hand.total}`;
    case 'pair':
      return hand.value === 1 ? 'A,A' : `${hand.value},${hand.value}`;
    case 'insurance':
      return 'Insurance';
  }
}

export const upLabel = (up: CardValue) => (up === 1 ? 'A' : String(up));

/**
 * The same strategy with a steeper bet ramp: twice the bets at higher counts
 * (the formula's top bet doubled, or every step of your table above the first
 * doubled), for comparing how much more it wins and how much more it risks.
 */
export function steeperRamp(strategy: PlayerStrategy, maxUnits: number): { strategy: PlayerStrategy; maxUnits: number } {
  const plan = strategy.betting;
  if (plan.kind === 'formula') return { strategy, maxUnits: maxUnits * 2 };
  return {
    strategy: { ...strategy, betting: { ...plan, units: plan.units.map((u, i) => (i === 0 ? u : Math.min(100, u * 2))) } },
    maxUnits,
  };
}
