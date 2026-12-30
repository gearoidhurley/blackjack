import { formatCard, parseCards, type Card } from '../cards';
import { applyAction, startHand, type Action, type HandState } from '../hand';

export const fold: Action = { type: 'fold' };
export const check: Action = { type: 'check' };
export const call: Action = { type: 'call' };
export const raiseTo = (to: number): Action => ({ type: 'raise', to });

/** Plays a list of actions in order. */
export function play(state: HandState, ...actions: Action[]): HandState {
  return actions.reduce(applyAction, state);
}

/** Starts a 1/2 hand with the button in seat 0 unless told otherwise. */
export function deal(stacks: number[], options: { button?: number; deck?: Card[]; seed?: number } = {}): HandState {
  return startHand({ stacks, button: 0, smallBlind: 1, bigBlind: 2, seed: 1, ...options });
}

/**
 * Builds a deck that deals chosen hole cards (one string per seat, all seats
 * playing) and a chosen board. Cards go out one at a time from the button's left.
 */
export function stackedDeck(holes: string[], board: string, button = 0): Card[] {
  const n = holes.length;
  const top: Card[] = [];
  for (let round = 0; round < 2; round++) {
    for (let i = 1; i <= n; i++) top.push(parseCards(holes[(button + i) % n])[round]);
  }
  top.push(...parseCards(board));
  if (new Set(top).size !== top.length) throw new Error(`Duplicate card in ${top.map(formatCard).join(' ')}`);
  const rest = Array.from({ length: 52 }, (_, card) => card).filter((card) => !top.includes(card));
  return [...top, ...rest];
}
