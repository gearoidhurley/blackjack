// Writes the outs and pot odds questions, with their answers and explanations.
// Every number is worked out by the engine from the cards and chips shown.
import { BET_SIZES, type MathsSpot } from '../content/maths';
import { rankOf, RANKS, type Card } from '../engine/cards';
import type { Rng } from '../engine/deck';
import { dealDraw, type DrawKind } from '../engine/draws';
import { chanceToHit, requiredEquity } from '../engine/equity';

export interface MathsQuestion {
  prompt: string;
  hole: Card[];
  board: Card[];
  /** Chips in the middle, including the bet you face, or null if chips don't matter here. */
  pot: number | null;
  /** The bet you face. */
  bet: number | null;
  options: string[];
  /** Every right answer. */
  fine: string[];
  /** One or two sentences, with the numbers. */
  reason: string;
}

/** Closer than this and calling and folding are worth about the same. */
export const CLOSE = 0.02;

export function askMaths(spot: MathsSpot, rng: Rng): MathsQuestion {
  switch (spot.type) {
    case 'outs':
      return askOuts(spot.kind, spot.street, rng);
    case 'chance':
      return askChance(spot.outs, spot.street, rng);
    case 'price':
      return askPrice(BET_SIZES[spot.bet], rng);
    case 'call':
      return askCall(spot.kind, spot.street, BET_SIZES[spot.bet], rng);
  }
}

const NO_CHIPS = { pot: null, bet: null };
const percent = (share: number) => `${Math.round(share * 100)}%`;
const boardSize = (street: 'flop' | 'turn') => (street === 'flop' ? 3 : 4);
const toCome = (street: 'flop' | 'turn') => (street === 'flop' ? 2 : 1);
/** Cards you can't see: 47 on the flop, 46 on the turn. */
const unseen = (street: 'flop' | 'turn') => 52 - 2 - boardSize(street);

const PLURALS: Record<string, string> = { T: '10s' };
const plural = (rank: number) => PLURALS[RANKS[rank]] ?? `${RANKS[rank]}s`;
const ranksIn = (cards: Card[]) => [...new Set(cards.map(rankOf))].sort((a, b) => b - a);

/** What you are drawing to, as in "make a flush". */
export function target(kind: DrawKind, hole: Card[], board: Card[]): string {
  const [high, low] = ranksIn(hole);
  switch (kind) {
    case 'flush':
      return 'a flush';
    case 'open-ended':
    case 'gutshot':
      return 'a straight';
    case 'flush-gutshot':
    case 'flush-open-ended':
      return 'a straight or a flush';
    case 'overcards':
      return `a pair of ${plural(high)} or ${plural(low)}`;
    case 'pair': {
      const paired = board.map(rankOf).includes(high) ? high : low;
      return `three ${plural(paired)}, or two pair with your ${RANKS[paired === high ? low : high].replace('T', '10')}`;
    }
    case 'set':
      return 'a full house or better';
  }
}

function countOuts(kind: DrawKind, hole: Card[], outs: Card[]): string {
  const total = `${outs.length} outs`;
  if (kind === 'flush') return `There are 13 cards of each suit and you can see 4 of yours, which leaves ${total}.`;
  if (kind === 'flush-gutshot' || kind === 'flush-open-ended') {
    const straights = kind === 'flush-gutshot' ? 4 : 8;
    const shared = 9 + straights - outs.length;
    return `9 cards make a flush and ${straights} make a straight, but ${shared} of them ${shared === 1 ? 'does' : 'do'} both. Count those once: ${total}.`;
  }
  if (kind === 'set') {
    const quads = outs.filter((card) => rankOf(card) === rankOf(hole[0])).length;
    return `Any card that pairs the board makes a full house (${outs.length - quads}), and the last ${RANKS[rankOf(hole[0])].replace('T', '10')} makes four of a kind (${quads}): ${total}.`;
  }
  const parts = ranksIn(outs).map((rank) => `${outs.filter((card) => rankOf(card) === rank).length} ${plural(rank)}`);
  return `The cards that help are ${parts.join(' and ')}: ${total}.`;
}

function askOuts(kind: DrawKind, street: 'flop' | 'turn', rng: Rng): MathsQuestion {
  const { hole, board, outs } = dealDraw(kind, boardSize(street), rng);
  // Counting the shared cards twice is the classic mistake, so offer it.
  const trap = kind === 'flush-gutshot' ? 13 : kind === 'flush-open-ended' ? 17 : null;
  return {
    prompt: `How many outs do you have to make ${target(kind, hole, board)}?`,
    hole,
    board,
    ...NO_CHIPS,
    ...choices(outs.length, trap, [4, 5, 6, 7, 8, 9, 10, 12, 13, 15, 17], 1, String, rng),
    reason: countOuts(kind, hole, outs),
  };
}

function askChance(outs: number, street: 'flop' | 'turn', rng: Rng): MathsQuestion {
  const chance = (n: number, on: 'flop' | 'turn') => 100 * chanceToHit(n, unseen(on), toCome(on));
  const answer = chance(outs, street);
  const times = 2 * toCome(street);
  const shortcut = outs * times;
  const off = Math.round(shortcut - answer);
  return {
    prompt:
      street === 'flop'
        ? `You have ${outs} outs on the flop. How often do you hit by the river?`
        : `You have ${outs} outs on the turn. How often do you hit on the river?`,
    hole: [],
    board: [],
    ...NO_CHIPS,
    ...choices(
      answer,
      chance(outs, street === 'flop' ? 'turn' : 'flop'),
      [2, 4, 5, 6, 8, 9, 12, 15].map((n) => chance(n, street)),
      4,
      (n) => `${Math.round(n)}%`,
      rng,
    ),
    reason: `Exactly ${answer.toFixed(1)}%. The shortcut is outs × ${times}: ${outs} × ${times} = ${shortcut}%${off >= 3 ? `, which runs ${off} points high with this many outs` : ''}.`,
  };
}

/** A pot and a bet in whole chips. */
export function chips(size: number, rng: Rng) {
  const before = 12 * (1 + Math.floor(rng() * 10));
  const bet = Math.round(before * size);
  return { before, bet, pot: before + bet, needed: requiredEquity({ toCall: bet, pot: before + bet }) };
}

function askPrice(size: number, rng: Rng): MathsQuestion {
  const { before, bet, pot, needed } = chips(size, rng);
  const others = Object.values(BET_SIZES).map((s) => 100 * requiredEquity({ toCall: s, pot: 1 + s }));
  return {
    prompt: `The pot was ${before} and your opponent bets ${bet}. How often must you win to break even on a call?`,
    hole: [],
    board: [],
    pot,
    bet,
    // Leaving your own call out of the final pot is the classic mistake, so offer it.
    ...choices(100 * needed, (100 * bet) / pot, others, 3, (n) => `${Math.round(n)}%`, rng),
    reason: `You pay ${bet} for a final pot of ${before} + ${bet} + ${bet} = ${pot + bet}. ${bet} ÷ ${pot + bet} = ${percent(needed)}.`,
  };
}

function askCall(kind: DrawKind, street: 'flop' | 'turn', size: number, rng: Rng): MathsQuestion {
  const { hole, board, outs } = dealDraw(kind, boardSize(street), rng);
  const { bet, pot, needed } = chips(size, rng);
  const chance = chanceToHit(outs.length, unseen(street), toCome(street));
  const close = Math.abs(chance - needed) < CLOSE;
  const verdict = close ? 'That is too close to matter: either is fine.' : chance > needed ? 'So call.' : 'So fold.';
  const cards = street === 'flop' ? 'two cards' : 'one card';
  return {
    prompt: `Your opponent goes all-in for ${bet}. Assume you win only if you make ${target(kind, hole, board)}.`,
    hole,
    board,
    pot,
    bet,
    options: ['Fold', 'Call'],
    fine: close ? ['Fold', 'Call'] : [chance > needed ? 'Call' : 'Fold'],
    reason: `${outs.length} outs with ${cards} to come hit ${percent(chance)} of the time, and calling ${bet} to win ${pot} needs ${percent(needed)}. ${verdict}`,
  };
}

/**
 * Four answers in order of size: the right one, the usual mistake, and others
 * from the pool, all at least `gap` apart so that only one can be right.
 */
export function choices(
  answer: number,
  trap: number | null,
  pool: number[],
  gap: number,
  write: (n: number) => string,
  rng: Rng,
) {
  const picked = [answer];
  const add = (n: number) => {
    if (picked.length < 4 && picked.every((p) => Math.abs(p - n) >= gap)) picked.push(n);
  };
  if (trap !== null) add(trap);
  // Nearest first, with some luck, so the wrong answers are believable but not always the same.
  const luck = new Map(pool.map((n) => [n, Math.abs(n - answer) * (0.5 + rng())]));
  [...pool].sort((a, b) => luck.get(a)! - luck.get(b)!).forEach(add);
  return { options: picked.sort((a, b) => a - b).map(write), fine: [write(answer)] };
}
