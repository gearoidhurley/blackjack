// Equity: the share of the pot a hand wins on average if all the cards are dealt
// out with no more betting. Everything here is exact, never a random sample.
import { RANKS, type Card } from './cards';
import { evaluate } from './evaluator';

/**
 * Each hand's share of the pot, from 0 to 1, over every possible way to finish
 * the board. A tie counts as an equal part of the pot.
 *
 * With no board this checks 1.7 million boards, so it takes a moment. The
 * screen must call it from a Web Worker.
 */
export function equity(hands: Card[][], board: Card[] = []): number[] {
  const known = [...hands.flat(), ...board];
  if (new Set(known).size !== known.length) throw new Error('The same card appears twice');
  if (hands.length < 2 || hands.some((hand) => hand.length !== 2)) throw new Error('Need two or more two-card hands');
  if (board.length > 5) throw new Error('A board has at most five cards');

  const unseen: Card[] = [];
  for (let card = 0; card < 52; card++) if (!known.includes(card)) unseen.push(card);

  const missing = 5 - board.length;
  // Each player's seven cards. The last `missing` places change with every board.
  const sevens = hands.map((hand) => [...hand, ...board, ...Array<Card>(missing).fill(0)]);
  const scores = hands.map(() => 0);
  const shares = hands.map(() => 0);
  let boards = 0;

  const dealFrom = (start: number, place: number): void => {
    if (place === 7) {
      boards++;
      let best = -1;
      let winners = 0;
      for (let i = 0; i < sevens.length; i++) {
        const score = (scores[i] = evaluate(sevens[i]));
        if (score > best) {
          best = score;
          winners = 1;
        } else if (score === best) winners++;
      }
      for (let i = 0; i < scores.length; i++) if (scores[i] === best) shares[i] += 1 / winners;
      return;
    }
    for (let i = start; i < unseen.length; i++) {
      for (const seven of sevens) seven[place] = unseen[i];
      dealFrom(i + 1, place + 1);
    }
  };
  dealFrom(0, 7 - missing);

  return shares.map((share) => share / boards);
}

/** Every pair of cards in a starting hand such as "QQ" (6), "AKs" (4) or "AKo" (12). */
export function handClassCombos(name: string): Card[][] {
  const [first, second] = [RANKS.indexOf(name[0]), RANKS.indexOf(name[1])];
  const kind = name.slice(2);
  const valid = first >= 0 && second >= 0 && (first === second ? kind === '' : kind === 's' || kind === 'o');
  if (!valid) throw new Error(`Not a starting hand: "${name}"`);

  const combos: Card[][] = [];
  for (let a = 0; a < 4; a++) {
    for (let b = 0; b < 4; b++) {
      if (first === second ? a < b : (a === b) === (kind === 's')) combos.push([first * 4 + a, second * 4 + b]);
    }
  }
  return combos;
}

/** Preflop equity of one starting hand against another, averaged over every suit combination. */
export function handClassEquity(hero: string, villain: string): number {
  // Swapping suits around never changes who wins, and it turns any version of
  // the first hand into any other. So one version against all the others is enough.
  const hand = handClassCombos(hero)[0];
  const others = handClassCombos(villain).filter((combo) => !combo.some((card) => hand.includes(card)));
  return others.reduce((sum, other) => sum + equity([hand, other])[0], 0) / others.length;
}

/** Chance that at least one of your outs comes, with `unseen` cards left and `toCome` still to be dealt. */
export function chanceToHit(outs: number, unseen: number, toCome: number): number {
  let miss = 1;
  for (let i = 0; i < toCome; i++) miss *= (unseen - outs - i) / (unseen - i);
  return 1 - miss;
}

/** Pot odds: the equity needed to call. `pot` is everything in the middle, including the bet you face. */
export function requiredEquity({ toCall, pot }: { toCall: number; pot: number }): number {
  return toCall / (pot + toCall);
}
