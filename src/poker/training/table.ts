// The table you play at: who sits where, dealing hands, and saving the ones you
// have played so that they can be reviewed later.
import { decide } from '../bots/decide';
import { STYLES, type StyleId } from '../bots/styles';
import type { Rng } from '../engine/deck';
import { applyAction, startHand, type Action, type HandState } from '../engine/hand';
import { viewToAct } from '../engine/view';
import { readJsonObject, writeJson, type ReadStorage, type WriteStorage } from '../../storage';

/** You always sit in seat 0. */
export const YOU = 0;
export const BIG_BLIND = 2;
/** Everyone starts every hand 100 big blinds deep, which is what the lessons and charts assume. */
export const STACK = 100 * BIG_BLIND;

/** The other seats, clockwise from your left. */
export const BOTS: readonly { name: string; style: StyleId }[] = [
  { name: 'Sam', style: 'station' },
  { name: 'Alex', style: 'regular' },
  { name: 'Max', style: 'maniac' },
  { name: 'Kit', style: 'nit' },
  { name: 'Robin', style: 'regular' },
];
export const botAt = (seat: number) => BOTS[seat - 1];

export function dealHand(button: number, seed: number): HandState {
  const stacks = Array(BOTS.length + 1).fill(STACK);
  return startHand({ stacks, button, smallBlind: BIG_BLIND / 2, bigBlind: BIG_BLIND, seed });
}

/** The action of the bot whose turn it is. */
export const botAction = (state: HandState, rng: Rng): Action => decide(viewToAct(state), botAt(state.toAct!).style, rng);

/** Plays on to the end once you are out of the hand. */
export function finishWithoutYou(state: HandState, rng: Rng): HandState {
  let next = state;
  while (next.toAct !== null) {
    if (next.toAct === YOU) throw new Error('You still have a decision to make');
    next = applyAction(next, botAction(next, rng));
  }
  return next;
}

// ---- Saved hands ----

/** Enough to replay a hand exactly: the seed gives the cards, and the actions do the rest. */
export interface SavedHand {
  /** When it was played, in milliseconds. */
  at: number;
  seed: number;
  button: number;
  /** The style in each seat, starting with your left. */
  bots: StyleId[];
  /** In order: f fold, k check, c call, r12 raise to 12 chips. */
  actions: string;
  /** Which of the actions you took after asking for a hint. */
  hinted?: number[];
}

const KEY = 'poker-trainer-hands';
const KEEP = 500;
const LETTERS = { fold: 'f', check: 'k', call: 'c' } as const;

export function toSaved(state: HandState, at: number, hinted: number[] = []): SavedHand {
  const actions = state.log.map(({ action }) => (action.type === 'raise' ? `r${action.to}` : LETTERS[action.type])).join(' ');
  return {
    at,
    seed: state.config.seed,
    button: state.config.button,
    bots: BOTS.map((b) => b.style),
    actions,
    ...(hinted.length > 0 && { hinted }),
  };
}

export const savedActions = (saved: Pick<SavedHand, 'actions'>): Action[] =>
  saved.actions.split(' ').map((letter) => {
    const type = { f: 'fold', k: 'check', c: 'call' }[letter] as 'fold' | 'check' | 'call' | undefined;
    return type ? { type } : { type: 'raise', to: Number(letter.slice(1)) };
  });

/** The hand up to your decision in a stored spot. */
export const replaySpot = (spot: Pick<SavedHand, 'button' | 'seed' | 'actions'>): HandState =>
  savedActions(spot).reduce(applyAction, dealHand(spot.button, spot.seed));

export const replay = (saved: SavedHand): HandState =>
  savedActions(saved).reduce(applyAction, dealHand(saved.button, saved.seed));

/** Oldest first. Anything unreadable is left out. */
export function loadHands(storage: ReadStorage | undefined): SavedHand[] {
  return readHands(readJsonObject(KEY, storage)?.hands);
}

/** The usable hands in a saved or imported list. */
export const readHands = (list: unknown): SavedHand[] => (Array.isArray(list) ? list.filter(isSavedHand) : []);

export const replaceHands = (hands: SavedHand[], storage: WriteStorage | undefined) =>
  writeJson(KEY, { hands: hands.slice(-KEEP) }, storage);

export function saveHand(hand: SavedHand, storage: (ReadStorage & WriteStorage) | undefined): void {
  writeJson(KEY, { hands: [...loadHands(storage), hand].slice(-KEEP) }, storage);
}

function isSavedHand(data: unknown): data is SavedHand {
  if (typeof data !== 'object' || data === null) return false;
  const hand = data as Partial<SavedHand>;
  return (
    [hand.at, hand.seed, hand.button].every(Number.isSafeInteger) &&
    Array.isArray(hand.bots) &&
    hand.bots.length === BOTS.length &&
    hand.bots.every((style) => style in STYLES) &&
    (hand.hinted === undefined || (Array.isArray(hand.hinted) && hand.hinted.every(Number.isSafeInteger))) &&
    typeof hand.actions === 'string' &&
    /^([fkc]|r\d+)( ([fkc]|r\d+))*$/.test(hand.actions)
  );
}
