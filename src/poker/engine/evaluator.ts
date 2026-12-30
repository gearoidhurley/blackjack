// Scores a poker hand of five to seven cards. A higher score wins and an equal
// score is a tie. With more than five cards, the best five are used.
//
// Ranks are held as 13-bit masks (bit 0 = two, bit 12 = ace), so "which ranks
// are here?" is one number, and straights and kickers come from small tables.
import type { Card } from './cards';

/** Weakest first. */
export const HAND_CATEGORIES = [
  'high card',
  'one pair',
  'two pair',
  'three of a kind',
  'straight',
  'flush',
  'full house',
  'four of a kind',
  'straight flush',
] as const;
export type HandCategory = (typeof HAND_CATEGORIES)[number];

// A score is the category, then up to five ranks as 4-bit digits, highest first.
const CATEGORY_SHIFT = 20;

const MASKS = 1 << 13;
const WHEEL = 0b1_0000_0000_1111; // A, 2, 3, 4, 5

/** 1 + the rank of the top card of the best straight in a mask, or 0 for none. */
const STRAIGHT = new Uint8Array(MASKS);
/** The highest five ranks in a mask as 4-bit digits. */
const TOP_FIVE = new Uint32Array(MASKS);

for (let mask = 0; mask < MASKS; mask++) {
  if ((mask & WHEEL) === WHEEL) STRAIGHT[mask] = 1 + 3; // five-high
  for (let high = 4; high <= 12; high++) {
    if (((mask >> (high - 4)) & 0b11111) === 0b11111) STRAIGHT[mask] = 1 + high;
  }
  let digits = 0;
  let found = 0;
  for (let rank = 12; rank >= 0 && found < 5; rank--) {
    if (mask & (1 << rank)) digits |= rank << (4 * (4 - found++));
  }
  TOP_FIVE[mask] = digits;
}

const topRank = (mask: number) => 31 - Math.clz32(mask);
/** The best `count` ranks in a mask, as the last digits of a score. */
const kickers = (mask: number, count: number) => TOP_FIVE[mask] >> (4 * (5 - count));

export function evaluate(cards: readonly Card[]): number {
  if (cards.length < 5 || cards.length > 7) throw new Error(`Need 5 to 7 cards, got ${cards.length}`);

  // Ranks seen at least once, twice, three and four times.
  let once = 0;
  let twice = 0;
  let thrice = 0;
  let quads = 0;
  let clubs = 0;
  let diamonds = 0;
  let hearts = 0;
  let spades = 0;
  for (let i = 0; i < cards.length; i++) {
    const card = cards[i];
    const bit = 1 << (card >> 2);
    quads |= thrice & bit;
    thrice |= twice & bit;
    twice |= once & bit;
    once |= bit;
    const suit = card & 3;
    if (suit === 0) clubs |= bit;
    else if (suit === 1) diamonds |= bit;
    else if (suit === 2) hearts |= bit;
    else spades |= bit;
  }

  // At most one suit can have five of seven cards.
  let flush = 0;
  if (hasFive(clubs)) flush = clubs;
  else if (hasFive(diamonds)) flush = diamonds;
  else if (hasFive(hearts)) flush = hearts;
  else if (hasFive(spades)) flush = spades;

  if (flush && STRAIGHT[flush]) return (8 << CATEGORY_SHIFT) | STRAIGHT[flush];
  if (quads) {
    const rank = topRank(quads);
    return (7 << CATEGORY_SHIFT) | (rank << 4) | kickers(once & ~(1 << rank), 1);
  }
  if (thrice) {
    const trips = topRank(thrice);
    const pairs = twice & ~(1 << trips); // a second set of trips counts as a pair
    if (pairs) return (6 << CATEGORY_SHIFT) | (trips << 4) | topRank(pairs);
  }
  if (flush) return (5 << CATEGORY_SHIFT) | TOP_FIVE[flush];
  if (STRAIGHT[once]) return (4 << CATEGORY_SHIFT) | STRAIGHT[once];
  if (thrice) {
    const trips = topRank(thrice);
    return (3 << CATEGORY_SHIFT) | (trips << 8) | kickers(once & ~(1 << trips), 2);
  }
  if (twice) {
    const high = topRank(twice);
    const rest = twice & ~(1 << high);
    if (rest) {
      const low = topRank(rest);
      return (2 << CATEGORY_SHIFT) | (high << 8) | (low << 4) | kickers(once & ~(1 << high) & ~(1 << low), 1);
    }
    return (1 << CATEGORY_SHIFT) | (high << 12) | kickers(once & ~(1 << high), 3);
  }
  return TOP_FIVE[once];
}

/** Whether a mask has at least five bits set: clear the lowest bit four times and see if any are left. */
function hasFive(mask: number): boolean {
  mask &= mask - 1;
  mask &= mask - 1;
  mask &= mask - 1;
  mask &= mask - 1;
  return mask !== 0;
}

export const categoryOf = (score: number): HandCategory => HAND_CATEGORIES[score >> CATEGORY_SHIFT];
