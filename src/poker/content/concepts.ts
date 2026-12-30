// What the drills of skills 4 to 8 ask besides the played spots, as data. The
// cards, answers and explanations are worked out in coach/concepts.ts.
import type { StyleId } from '../bots/styles';
import type { DrawKind } from '../engine/draws';
import { BET_SIZES, type BetSize } from './maths';
import { CHARTS } from './ranges';

export type FlopKind = 'dry' | 'paired' | 'two-suits' | 'connected' | 'connected-two-suits' | 'one-suit';

export type ConceptSpot =
  | { type: 'texture'; flops: [FlopKind, FlopKind] }
  | { type: 'thin'; worse: number; better: number }
  | { type: 'size'; small: number; big: number }
  | { type: 'folds'; bet: BetSize }
  | { type: 'semi'; kind: DrawKind; bet: BetSize; folds: number }
  | { type: 'combos'; hand: 'pair' | 'any' | 'suited'; seen: number }
  | { type: 'count'; bet: BetSize; answer: 'Call' | 'Fold' }
  | { type: 'raiser'; chartId: string }
  | { type: 'stats'; style: StyleId; version: number };

/** How often each type plays a hand and raises before the flop, measured over 24,000 hands at this table. */
export const TYPE_STATS: Record<StyleId, { vpip: number; pfr: number }> = {
  station: { vpip: 0.465, pfr: 0.027 },
  nit: { vpip: 0.09, pfr: 0.061 },
  maniac: { vpip: 0.488, pfr: 0.382 },
  regular: { vpip: 0.212, pfr: 0.167 },
};

const FLOPS: FlopKind[] = ['dry', 'paired', 'two-suits', 'connected', 'connected-two-suits', 'one-suit'];
/** These have about as many draws as each other. */
const TOO_CLOSE = ['dry-paired'];
/** Worse and better hands that would call a bet. */
const CALLERS = [
  [12, 6],
  [6, 12],
  [9, 4],
  [5, 9],
  [16, 10],
  [7, 11],
  [8, 8],
  [20, 12],
  [10, 16],
  [3, 7],
] as const;
/** Out of 100 times, how often a bet of a third of the pot and one of the whole pot get called. */
const CALLED = [
  [60, 40],
  [90, 20],
  [70, 50],
  [80, 20],
  [50, 35],
  [75, 15],
  [60, 20],
  [90, 60],
] as const;
const SEMI_KINDS: DrawKind[] = ['flush', 'open-ended', 'gutshot', 'flush-open-ended'];

/** Every spot by id. The ids are what gets saved, so don't change them. */
const entries: [string, ConceptSpot][] = [
  ...FLOPS.flatMap((a, i) =>
    FLOPS.slice(i + 1)
      .filter((b) => !TOO_CLOSE.includes(`${a}-${b}`))
      .map((b): [string, ConceptSpot] => [`texture:${a}-${b}`, { type: 'texture', flops: [a, b] }]),
  ),
  ...CALLERS.map(([worse, better]): [string, ConceptSpot] => [`thin:${worse}-${better}`, { type: 'thin', worse, better }]),
  ...CALLED.map(([small, big]): [string, ConceptSpot] => [`size:${small}-${big}`, { type: 'size', small, big }]),
  ...(Object.keys(BET_SIZES) as BetSize[]).map((bet): [string, ConceptSpot] => [`folds:${bet}`, { type: 'folds', bet }]),
  ...SEMI_KINDS.flatMap((kind) =>
    (['half', 'pot'] as const).flatMap((bet) =>
      [10, 25, 40, 55].map((folds): [string, ConceptSpot] => [
        `semi:${kind}-${bet}-${folds}`,
        { type: 'semi', kind, bet, folds },
      ]),
    ),
  ),
  ...(['pair', 'any', 'suited'] as const).flatMap((hand) =>
    [0, 1, 2].map((seen): [string, ConceptSpot] => [`combos:${hand}-${seen}`, { type: 'combos', hand, seen }]),
  ),
  ...(['third', 'half', 'threequarters', 'pot', 'double'] as const).flatMap((bet) =>
    (['Call', 'Fold'] as const).map((answer): [string, ConceptSpot] => [
      `count:${bet}-${answer.toLowerCase()}`,
      { type: 'count', bet, answer },
    ]),
  ),
  // Only raises that always include enough hands to choose from.
  ...CHARTS.filter((c) => !c.villain).map((c): [string, ConceptSpot] => [`raiser:${c.id}`, { type: 'raiser', chartId: c.id }]),
  ...(Object.keys(TYPE_STATS) as StyleId[]).flatMap((style) =>
    [1, 2, 3].map((version): [string, ConceptSpot] => [`stats:${style}-${version}`, { type: 'stats', style, version }]),
  ),
];
export const CONCEPT_SPOTS: ReadonlyMap<string, ConceptSpot> = new Map(entries);

/** The kinds of question in each skill, by the part of the id before the colon, for the progress page. */
export const TOPICS = {
  cbet: {
    cbet: 'Betting after you raised',
    texture: 'Reading the flop',
  },
  value: {
    value: 'Bet or check with a fair hand',
    thin: 'Counting who calls',
    size: 'Choosing a size',
  },
  bluff: {
    bluff: 'Bet or check with a weak hand',
    folds: 'Folds a bluff needs',
    semi: 'Bluffing with a draw',
  },
  ranges: {
    read: 'Facing a bet',
    combos: 'Counting combinations',
    count: 'Calling against a range',
    raiser: 'What a raise means',
  },
  types: {
    adjust: 'Same hand, different player',
    stats: 'Spotting the type',
  },
} as const;
export type LaterSkill = keyof typeof TOPICS;
