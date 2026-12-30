// What one player can see. Bots (and later the coach) get this and never the
// HandState itself, which holds everyone's cards, the deck and the seed.
import type { Card } from './cards';
import { legalActions, type Action, type HandState, type LegalActions, type Player, type Street } from './hand';
import { positionsAt, type Position } from './positions';

export interface PlayerView {
  seat: number;
  hole: Card[];
  board: Card[];
  street: Street;
  bigBlind: number;
  /** Everyone's public details, by seat. */
  players: (Pick<Player, 'stack' | 'status' | 'streetBet' | 'totalBet'> & { position: Position | null })[];
  /** All chips in the middle, including bets on this street. */
  pot: number;
  currentBet: number;
  legal: LegalActions;
  log: { seat: number; street: Street; action: Action }[];
}

/** The view of the player whose turn it is. */
export function viewToAct(state: HandState): PlayerView {
  const seat = state.toAct;
  if (seat === null) throw new Error('The hand is over');
  const positions = positionsAt(
    state.players.map((p) => p.status !== 'out'),
    state.config.button,
  );
  return {
    seat,
    hole: [...state.players[seat].hole],
    board: [...state.board],
    street: state.street,
    bigBlind: state.config.bigBlind,
    players: state.players.map(({ stack, status, streetBet, totalBet }, i) => ({
      stack,
      status,
      streetBet,
      totalBet,
      position: positions[i],
    })),
    pot: potOf(state),
    currentBet: state.currentBet,
    legal: legalActions(state),
    log: structuredClone(state.log),
  };
}

export const potOf = (state: HandState): number => state.players.reduce((sum, p) => sum + p.totalBet, 0);

/** The nearest legal raise to a wanted total bet, in whole chips. Null if raising isn't allowed. */
export function legalRaise(legal: LegalActions, to: number): Action | null {
  return legal.raise && { type: 'raise', to: Math.max(legal.raise.min, Math.min(legal.raise.max, Math.round(to))) };
}

/** The total bet that raises by a share of the pot, counting the call first, as players do. */
export const potShareBet = (view: Pick<PlayerView, 'currentBet' | 'pot' | 'legal'>, share: number): number =>
  view.currentBet + share * (view.pot + view.legal.call);
