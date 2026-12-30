// Finds the draw in a hand on the flop or turn, and the exact cards (outs) that complete it.
import { rankOf, suitOf, type Card } from './cards';
import type { Rng } from './deck';
import { categoryOf, evaluate } from './evaluator';

export const DRAW_KINDS = [
  'flush',
  'open-ended',
  'gutshot',
  'flush-gutshot',
  'flush-open-ended',
  'overcards',
  'pair',
  'set',
] as const;
export type DrawKind = (typeof DRAW_KINDS)[number];

export interface Draw {
  kind: DrawKind;
  outs: Card[];
}

const maskOf = (cards: Card[]) => cards.reduce((mask, card) => mask | (1 << rankOf(card)), 0);

function hasStraight(cards: Card[]): boolean {
  const mask = maskOf(cards);
  const withLowAce = (mask << 1) | (mask >> 12);
  for (let low = 0; low <= 9; low++) if (((withLowAce >> low) & 0b11111) === 0b11111) return true;
  return false;
}

/**
 * Reads a hand that is clearly one kind of draw, or returns null. It is strict
 * on purpose, so a drill question never has a debatable answer: no pair or
 * three of a suit on the board, and straights and flushes use both hole cards.
 *
 * "open-ended" covers every straight draw that two different ranks complete.
 */
export function readDraw(hole: Card[], board: Card[]): Draw | null {
  const boardRanks = board.map(rankOf);
  if (new Set(boardRanks).size < board.length) return null;
  if ([0, 1, 2, 3].some((suit) => board.filter((card) => suitOf(card) === suit).length > 2)) return null;

  const known = [...hole, ...board];
  const unseen: Card[] = [];
  for (let card = 0; card < 52; card++) if (!known.includes(card)) unseen.push(card);
  const holeRanks = hole.map(rankOf);
  const matches = holeRanks.filter((rank) => boardRanks.includes(rank)).length;
  const now = categoryOf(evaluate(known));

  if (holeRanks[0] === holeRanks[1]) {
    if (now !== 'three of a kind') return null;
    const improved = (card: Card) => ['full house', 'four of a kind'].includes(categoryOf(evaluate([...known, card])));
    return { kind: 'set', outs: unseen.filter(improved) };
  }

  const suited = suitOf(hole[0]) === suitOf(hole[1]);
  const flushDraw = suited && board.filter((card) => suitOf(card) === suitOf(hole[0])).length === 2;
  const flushOuts = flushDraw ? unseen.filter((card) => suitOf(card) === suitOf(hole[0])) : [];
  const straightOuts = unseen.filter((card) => hasStraight([...known, card]));
  // Without either hole card the straight must fall apart, or the board is doing the work.
  if (straightOuts.some((card) => hole.some((drop) => hasStraight([...known.filter((c) => c !== drop), card])))) return null;

  if (matches === 1) {
    if (now !== 'one pair' || flushDraw || straightOuts.length > 0) return null;
    return { kind: 'pair', outs: unseen.filter((card) => holeRanks.includes(rankOf(card))) };
  }
  if (matches > 0 || now !== 'high card') return null;

  const outs = [...new Set([...flushOuts, ...straightOuts])];
  if (straightOuts.length === 0) {
    if (flushDraw) return { kind: 'flush', outs };
    if (Math.min(...holeRanks) < Math.max(...boardRanks)) return null;
    return { kind: 'overcards', outs: unseen.filter((card) => holeRanks.includes(rankOf(card))) };
  }
  if (straightOuts.length === 4) return { kind: flushDraw ? 'flush-gutshot' : 'gutshot', outs };
  if (straightOuts.length === 8) return { kind: flushDraw ? 'flush-open-ended' : 'open-ended', outs };
  return null;
}

/** Deals random hands until one is the wanted kind of draw. `boardSize` is 3 for the flop, 4 for the turn. */
export function dealDraw(kind: DrawKind, boardSize: 3 | 4, rng: Rng): { hole: Card[]; board: Card[]; outs: Card[] } {
  for (let tries = 0; tries < 1_000_000; tries++) {
    const cards: Card[] = [];
    while (cards.length < 2 + boardSize) {
      const card = Math.floor(rng() * 52);
      if (!cards.includes(card)) cards.push(card);
    }
    const [hole, board] = [cards.slice(0, 2).sort((a, b) => b - a), cards.slice(2)];
    if (!couldBe(kind, hole, board)) continue;
    const draw = readDraw(hole, board);
    if (draw?.kind === kind) return { hole, board, outs: draw.outs };
  }
  throw new Error(`Could not deal a ${kind} draw`);
}

/** A quick first look, so that most wrong deals are thrown away cheaply. */
function couldBe(kind: DrawKind, hole: Card[], board: Card[]): boolean {
  const pair = rankOf(hole[0]) === rankOf(hole[1]);
  if (kind === 'set') return pair;
  if (pair) return false;
  if (!kind.startsWith('flush')) return true;
  return suitOf(hole[0]) === suitOf(hole[1]) && board.filter((card) => suitOf(card) === suitOf(hole[0])).length === 2;
}
