// One hand of No-Limit Hold'em, from the blinds to the last chip paid out.
//
// The hand is plain data. startHand() makes it, and applyAction() returns a new
// copy with one more action played, never changing the old one. That makes it
// easy to step back through a hand for review, or replay it from its seed.
//
// HandState contains every hidden card. Bots and the coach must only ever be
// given what a real player in that seat could see.
import type { Card } from './cards';
import { shuffledDeck } from './deck';
import { evaluate } from './evaluator';
import { buildPots, sharePots, type SharedPot } from './pots';

export type Street = 'preflop' | 'flop' | 'turn' | 'river';

export type Action =
  | { type: 'fold' }
  | { type: 'check' }
  | { type: 'call' }
  /** Bets are raises too. `to` is the player's total bet for this street. */
  | { type: 'raise'; to: number };

export interface LegalActions {
  fold: boolean;
  check: boolean;
  /** Chips needed to call (never more than the player has), or 0 if there is nothing to call. */
  call: number;
  /** The smallest and largest total bet allowed, or null if this player can't raise. */
  raise: { min: number; max: number } | null;
}

export interface Player {
  /** Empty for a seat that isn't playing this hand. */
  hole: Card[];
  stack: number;
  status: 'active' | 'folded' | 'all-in' | 'out';
  /** Chips put in on this street. */
  streetBet: number;
  /** Chips put in during the whole hand. */
  totalBet: number;
  /** The bet this player last responded to on this street, or null if they haven't acted yet. */
  respondedTo: number | null;
}

export interface HandConfig {
  /** One per seat. A seat with 0 chips is not dealt in. */
  stacks: number[];
  button: number;
  smallBlind: number;
  bigBlind: number;
  /** The same seed always deals the same cards. */
  seed: number;
  /** For tests: deal from this exact deck instead of shuffling. */
  deck?: Card[];
}

export interface HandResult {
  /** False when everyone else folded, so no cards had to be shown. */
  showdown: boolean;
  pots: SharedPot[];
  /** The part of the last bet that nobody called. */
  refund: { seat: number; amount: number } | null;
  /** Chips won from the pots by each seat, not counting the refund. */
  payouts: number[];
}

export interface HandState {
  config: HandConfig;
  players: Player[];
  board: Card[];
  /** Cards still to come. */
  deck: Card[];
  street: Street;
  /** The highest total bet on this street. */
  currentBet: number;
  /** The size of the last full raise on this street: the next raise must be at least this big. */
  lastFullRaise: number;
  /** Whose turn it is, or null once the hand is over. */
  toAct: number | null;
  /** Everything the players did, in order. */
  log: { seat: number; street: Street; action: Action }[];
  result: HandResult | null;
}

export function startHand(config: HandConfig): HandState {
  const { stacks, button, smallBlind, bigBlind } = config;
  if (stacks.some((stack) => !Number.isInteger(stack) || stack < 0)) throw new Error('Stacks must be whole chips');
  if (!Number.isInteger(smallBlind) || !Number.isInteger(bigBlind) || smallBlind < 1 || bigBlind < smallBlind) {
    throw new Error('Blinds must be whole chips, with the big blind at least as big as the small blind');
  }
  if (stacks.filter((stack) => stack > 0).length < 2) throw new Error('A hand needs at least two players with chips');
  if (!(stacks[button] > 0)) throw new Error('The button must be at a seat with chips');

  const deck = [...(config.deck ?? shuffledDeck(config.seed))];
  const state: HandState = {
    config,
    players: stacks.map((stack) => ({
      hole: [],
      stack,
      status: stack > 0 ? 'active' : 'out',
      streetBet: 0,
      totalBet: 0,
      respondedTo: null,
    })),
    board: [],
    deck,
    street: 'preflop',
    // The full big blind has to be called even if the player posting it is short.
    currentBet: bigBlind,
    lastFullRaise: bigBlind,
    toAct: null,
    log: [],
    result: null,
  };

  const order = seatsAfter(state, button).filter((seat) => state.players[seat].status !== 'out');
  for (let round = 0; round < 2; round++) {
    for (const seat of order) state.players[seat].hole.push(deck.shift()!);
  }

  // Heads-up, the button posts the small blind. `order` ends with the button.
  const [small, big] = order.length === 2 ? [order[1], order[0]] : order;
  putIn(state.players[small], smallBlind);
  putIn(state.players[big], bigBlind);
  moveOn(state, big);
  return state;
}

export function legalActions(state: HandState): LegalActions {
  if (state.toAct === null) throw new Error('The hand is over');
  const player = state.players[state.toAct];
  const owed = amountOwed(state, state.toAct);

  // A player who already acted may only raise again once the bet has gone up by
  // at least a full raise since then, in one go or through several short all-ins.
  const reopened = player.respondedTo === null || state.currentBet - player.respondedTo >= state.lastFullRaise;
  const someoneCanRespond = state.players.some((p) => p !== player && p.status === 'active');
  const max = player.streetBet + player.stack;
  const canRaise = reopened && someoneCanRespond && max > state.currentBet;

  return {
    fold: owed > 0,
    check: owed === 0,
    call: Math.min(owed, player.stack),
    // Going all-in is always allowed, even for less than the minimum raise.
    raise: canRaise ? { min: Math.min(state.currentBet + state.lastFullRaise, max), max } : null,
  };
}

/** Plays one action and returns the new state. Throws if the action isn't legal. */
export function applyAction(before: HandState, action: Action): HandState {
  const legal = legalActions(before);
  const seat = before.toAct!;
  const state: HandState = {
    ...before,
    players: before.players.map((p) => ({ ...p })),
    board: [...before.board],
    deck: [...before.deck],
    log: [...before.log, { seat, street: before.street, action }],
  };
  const player = state.players[seat];

  switch (action.type) {
    case 'fold':
      if (!legal.fold) throw new Error('No need to fold: checking is free');
      player.status = 'folded';
      break;
    case 'check':
      if (!legal.check) throw new Error(`Can't check: there is ${legal.call} to call`);
      break;
    case 'call':
      if (legal.call === 0) throw new Error('There is nothing to call');
      putIn(player, legal.call);
      break;
    case 'raise': {
      const { to } = action;
      if (!legal.raise) throw new Error("This player can't raise");
      if (!Number.isInteger(to) || to < legal.raise.min || to > legal.raise.max) {
        throw new Error(`A raise must be a whole number from ${legal.raise.min} to ${legal.raise.max}, not ${to}`);
      }
      // A short all-in raises the bet to call, but not the size of the next raise.
      state.lastFullRaise = Math.max(state.lastFullRaise, to - state.currentBet);
      state.currentBet = to;
      putIn(player, to - player.streetBet);
      break;
    }
  }
  player.respondedTo = state.currentBet;
  moveOn(state, seat);
  return state;
}

/** The next seat with chips after the button, for the next hand. */
export function nextButton(stacks: number[], button: number): number {
  for (let i = 1; i <= stacks.length; i++) {
    const seat = (button + i) % stacks.length;
    if (stacks[seat] > 0) return seat;
  }
  throw new Error('Nobody has any chips');
}

// ---- The steps between actions. These change the state they are given. ----

/** All seats, clockwise, starting after `seat` and ending with it. */
function seatsAfter(state: HandState, seat: number): number[] {
  const n = state.players.length;
  return Array.from({ length: n }, (_, i) => (seat + 1 + i) % n);
}

const inHand = (player: Player) => player.status === 'active' || player.status === 'all-in';

function putIn(player: Player, chips: number): void {
  const amount = Math.min(chips, player.stack);
  player.stack -= amount;
  player.streetBet += amount;
  player.totalBet += amount;
  if (player.stack === 0) player.status = 'all-in';
}

/** What a player must add to stay in. */
function amountOwed(state: HandState, seat: number): number {
  const others = state.players.filter((p, i) => i !== seat && inHand(p));
  // When everyone else is all-in, there's no point paying more than they put in.
  const target = others.some((p) => p.status === 'active')
    ? state.currentBet
    : Math.min(state.currentBet, Math.max(...others.map((p) => p.streetBet)));
  return Math.max(0, target - state.players[seat].streetBet);
}

function mustAct(state: HandState, seat: number): boolean {
  const player = state.players[seat];
  if (player.status !== 'active') return false;
  if (amountOwed(state, seat) > 0) return true;
  // Nothing to pay: they still get a turn, unless there's nobody left to bet against.
  const someoneCanRespond = state.players.some((p) => p !== player && p.status === 'active');
  return player.respondedTo === null && someoneCanRespond;
}

/** After an action by `seat`: find the next player, deal the next street, or finish the hand. */
function moveOn(state: HandState, seat: number): void {
  if (state.players.filter(inHand).length === 1) return finish(state, false);

  let after = seat;
  for (;;) {
    const next = seatsAfter(state, after).find((s) => mustAct(state, s));
    if (next !== undefined) {
      state.toAct = next;
      return;
    }
    if (state.street === 'river') return finish(state, true);
    dealNextStreet(state);
    after = state.config.button;
  }
}

function dealNextStreet(state: HandState): void {
  const next = { preflop: 'flop', flop: 'turn', turn: 'river', river: 'river' } as const;
  state.street = next[state.street];
  // No burn cards: they stop cheating with real cards and don't change any odds.
  state.board.push(...state.deck.splice(0, state.street === 'flop' ? 3 : 1));
  state.currentBet = 0;
  state.lastFullRaise = state.config.bigBlind;
  for (const player of state.players) {
    player.streetBet = 0;
    player.respondedTo = null;
  }
}

function finish(state: HandState, showdown: boolean): void {
  const { pots, refund } = buildPots(state.players.map((p, seat) => ({ seat, amount: p.totalBet, folded: !inHand(p) })));
  const scores = state.players.map((p) => (showdown && inHand(p) ? evaluate([...p.hole, ...state.board]) : 0));
  const shared = sharePots(pots, scores, seatsAfter(state, state.config.button));

  state.players.forEach((player, seat) => (player.stack += shared.payouts[seat]));
  if (refund) state.players[refund.seat].stack += refund.amount;
  state.toAct = null;
  state.result = { showdown, refund, ...shared };
}
