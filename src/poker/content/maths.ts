// What the outs and pot odds drill asks about, as data. The questions
// themselves (cards, numbers and answers) are worked out in coach/maths.ts.
import type { DrawKind } from '../engine/draws';

export type MathsSpot =
  | { type: 'outs'; kind: DrawKind; street: 'flop' | 'turn' }
  | { type: 'chance'; outs: number; street: 'flop' | 'turn' }
  | { type: 'price'; bet: BetSize }
  | { type: 'call'; kind: DrawKind; street: 'flop' | 'turn'; bet: BetSize };

/** Bets as a share of the pot. Pots are multiples of 12, so every bet is a whole number. */
export const BET_SIZES = { quarter: 1 / 4, third: 1 / 3, half: 1 / 2, threequarters: 3 / 4, pot: 1, double: 2 } as const;
export type BetSize = keyof typeof BET_SIZES;

const STREETS = ['flop', 'turn'] as const;
const SIZES = Object.keys(BET_SIZES) as BetSize[];
const KINDS: DrawKind[] = ['flush', 'open-ended', 'gutshot', 'flush-gutshot', 'flush-open-ended', 'overcards', 'pair', 'set'];
/** A set is usually already the best hand, so "you only win if you hit" makes no sense for it. */
const CALLING_KINDS = KINDS.filter((kind) => kind !== 'set');

/** The types of question, for the progress page. The keys start each saved spot's id. */
export const MATHS_TOPICS = {
  outs: 'Counting outs',
  chance: 'Chance to hit',
  price: 'Pot odds',
  call: 'Call or fold',
} as const;

/** Every spot by id. The ids are what gets saved, so don't change them. */
export const MATHS_SPOTS: ReadonlyMap<string, MathsSpot> = new Map<string, MathsSpot>([
  ...STREETS.flatMap((street) => KINDS.map((kind) => [`outs:${kind}-${street}`, { type: 'outs', kind, street }] as const)),
  ...STREETS.flatMap((street) =>
    [2, 4, 5, 6, 8, 9, 12, 15].map((outs) => [`chance:${outs}-${street}`, { type: 'chance', outs, street }] as const),
  ),
  ...SIZES.map((bet) => [`price:${bet}`, { type: 'price', bet }] as const),
  ...STREETS.flatMap((street) =>
    CALLING_KINDS.flatMap((kind) =>
      SIZES.map((bet) => [`call:${kind}-${street}-${bet}`, { type: 'call', kind, street, bet }] as const),
    ),
  ),
]);
