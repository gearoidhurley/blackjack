// Your named strategies, saved in the browser and checked carefully on load:
// anything damaged is dropped (or the whole strategy, if it can't be trusted).
import { CARD_VALUES, type CardValue, type ChartCell } from '../engine';
import { browserStorage, readJsonObject, writeJson, type ReadStorage, type WriteStorage } from '../storage';
import {
  DEFAULT_BET_PLAN,
  parseCellKey,
  RAMP_COUNTS,
  type BetPlan,
  type CountPlay,
  type CountPlayEdit,
  type DeviationHand,
  type PlayerStrategy,
} from './strategy';

export const STRATEGIES_KEY = 'blackjack.strategies.v1';

export interface SavedStrategies {
  strategies: PlayerStrategy[];
  /** The one being edited / simulated. */
  selectedId: string | null;
}

export const NO_STRATEGIES: SavedStrategies = {
  strategies: [],
  selectedId: null,
};

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const CELLS: readonly string[] = ['H', 'S', 'D', 'Ds', 'P', 'Rh', 'Rs', 'Rp'];
const PLAYS: readonly string[] = ['hit', 'stand', 'double', 'split', 'surrender', 'insurance', 'no-insurance'];
const isIndex = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= -20 && v <= 20;
const isUp = (v: unknown): v is CardValue => (CARD_VALUES as readonly unknown[]).includes(v);
const isText = (v: unknown, max = 60): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= max;

function chartOf(v: unknown): Record<string, ChartCell> {
  if (!isObj(v)) return {};
  return Object.fromEntries(
    Object.entries(v).filter(([key, cell]) => parseCellKey(key) !== null && CELLS.includes(cell as string)),
  ) as Record<string, ChartCell>;
}

function editsOf(v: unknown): Record<string, CountPlayEdit> {
  if (!isObj(v)) return {};
  const out: Record<string, CountPlayEdit> = {};
  for (const [id, e] of Object.entries(v)) {
    if (isObj(e) && typeof e.enabled === 'boolean' && isIndex(e.index)) out[id] = { enabled: e.enabled, index: e.index };
  }
  return out;
}

function handOf(v: unknown): DeviationHand | null {
  if (!isObj(v)) return null;
  if (v.kind === 'insurance') return { kind: 'insurance' };
  if ((v.kind === 'hard' || v.kind === 'soft') && typeof v.total === 'number' && Number.isInteger(v.total)) {
    const ok = v.kind === 'hard' ? v.total >= 4 && v.total <= 20 : v.total >= 13 && v.total <= 20;
    return ok ? { kind: v.kind, total: v.total } : null;
  }
  if (v.kind === 'pair' && isUp(v.value)) return { kind: 'pair', value: v.value };
  return null;
}

function customPlayOf(v: unknown): CountPlay | null {
  if (!isObj(v)) return null;
  const hand = handOf(v.hand);
  if (!hand || !isText(v.id) || !isText(v.name) || !isUp(v.up) || !isIndex(v.index)) return null;
  if (!PLAYS.includes(v.atOrAbove as string)) return null;
  if (v.below !== 'chart' && !PLAYS.includes(v.below as string)) return null;
  if (typeof v.enabled !== 'boolean') return null;
  return {
    id: v.id,
    name: v.name,
    hand,
    up: v.up,
    index: v.index,
    atOrAbove: v.atOrAbove as CountPlay['atOrAbove'],
    below: v.below as CountPlay['below'],
    enabled: v.enabled,
    custom: true,
  };
}

function betPlanOf(v: unknown): BetPlan {
  if (!isObj(v)) return DEFAULT_BET_PLAN;
  const kind = v.kind === 'table' ? 'table' : 'formula';
  const units =
    Array.isArray(v.units) &&
    v.units.length === RAMP_COUNTS.length &&
    v.units.every((u) => typeof u === 'number' && Number.isInteger(u) && u >= 1 && u <= 100)
      ? (v.units as number[])
      : DEFAULT_BET_PLAN.units;
  const sitOutBelow = isIndex(v.sitOutBelow) ? v.sitOutBelow : null;
  return { kind, units, sitOutBelow };
}

export function strategyOf(v: unknown): PlayerStrategy | null {
  if (!isObj(v) || !isText(v.id) || !isText(v.name)) return null;
  return {
    id: v.id,
    name: v.name,
    chart: chartOf(v.chart),
    countPlayEdits: editsOf(v.countPlayEdits),
    customCountPlays: Array.isArray(v.customCountPlays)
      ? v.customCountPlays.map(customPlayOf).filter((p): p is CountPlay => p !== null)
      : [],
    betting: betPlanOf(v.betting),
  };
}

export function loadStrategies(storage: ReadStorage | undefined = browserStorage()): SavedStrategies {
  const data = readJsonObject(STRATEGIES_KEY, storage);
  if (!data || !Array.isArray(data.strategies)) return NO_STRATEGIES;
  const strategies = data.strategies.map(strategyOf).filter((s): s is PlayerStrategy => s !== null);
  // Two with the same id can't both be edited: keep the first.
  const unique = strategies.filter((s, i) => strategies.findIndex((t) => t.id === s.id) === i);
  const selectedId = typeof data.selectedId === 'string' && unique.some((s) => s.id === data.selectedId) ? data.selectedId : null;
  return { strategies: unique, selectedId };
}

export function saveStrategies(saved: SavedStrategies, storage: WriteStorage | undefined = browserStorage()): void {
  writeJson(STRATEGIES_KEY, saved, storage);
}
