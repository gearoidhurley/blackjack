// What the coach expects from each type of opponent. The table shows you every
// player's type, so the coach may use it too. These are rough descriptions of how
// such players behave, kept apart from the bots' own settings on purpose.
import type { StyleId } from '../bots/styles';

/** The type of the player in each seat, or null for you. */
export type Types = readonly (StyleId | null)[];

/** Hands between two places in the starting-hand order: [0, 0.2] is the best 20%. */
type Slice = [from: number, to: number];

/** How often they do this with their strongest hands, with strong draws and with the rest. */
interface Mix {
  /** The strongest part of their range, which always does it. */
  top: number;
  draws: number;
  rest: number;
}

export interface Habits {
  /** How the coach refers to their hands. */
  hands: string;
  /** Raising first, 3-betting, and raising again. */
  raise: [Slice, Slice, Slice];
  /** Calling the blind, calling a raise, and calling a 3-bet or more. */
  call: [Slice, Slice, Slice];
  bet: Mix;
  raiseAfterFlop: Mix;
  callAfterFlop: Mix;
  /** How much more often they call than "defend enough to stop bluffs" says. */
  callsBets: number;
  /** Whether the preflop charts, made for solid opponents, describe their raises. */
  chartsFit: boolean;
  /**
   * Before the flop, how much of its equity a weak hand really gets against them: a low
   * guess and a high one. Between the two, calling and folding both count as fine.
   */
  playsOn: [low: number, high: number];
  /**
   * Never criticise just calling their bets. A maniac keeps bluffing if you let
   * them, and a nit only bets hands that welcome a raise.
   */
  justCall: boolean;
  /**
   * They often bet when you check to them, so checking a strong hand can win more than
   * betting it. The coach never criticises that check, and prefers it if they do so 'often'.
   */
  betsForYou: 'often' | 'sometimes' | 'rarely';
  /** Their bets are nearly always strong, so folding anything short of a great hand is fine. */
  onlyBetsStrong: boolean;
}

export const HABITS: Record<StyleId, Habits> = {
  regular: {
    hands: 'the hands they are likely to hold',
    raise: [
      [0, 0.2],
      [0, 0.08],
      [0, 0.04],
    ],
    call: [
      [0.06, 0.6],
      [0.04, 0.25],
      [0.015, 0.12],
    ],
    bet: { top: 0.4, draws: 0.7, rest: 0.3 },
    raiseAfterFlop: { top: 0.2, draws: 0.4, rest: 0.08 },
    callAfterFlop: { top: 0.6, draws: 1, rest: 0.15 },
    callsBets: 1.1,
    chartsFit: true,
    playsOn: [0.78, 1],
    justCall: false,
    betsForYou: 'sometimes',
    onlyBetsStrong: false,
  },
  station: {
    hands: 'a calling station’s likely hands',
    raise: [
      [0, 0.05],
      [0, 0.02],
      [0, 0.012],
    ],
    call: [
      [0.04, 0.55],
      [0.015, 0.42],
      [0.01, 0.2],
    ],
    bet: { top: 0.25, draws: 0.2, rest: 0.06 },
    raiseAfterFlop: { top: 0.08, draws: 0.05, rest: 0.03 },
    callAfterFlop: { top: 0.7, draws: 1, rest: 0.4 },
    callsBets: 1.4,
    chartsFit: true,
    playsOn: [0.78, 1],
    justCall: false,
    betsForYou: 'rarely',
    onlyBetsStrong: true,
  },
  nit: {
    hands: 'a nit’s likely hands',
    raise: [
      [0, 0.12],
      [0, 0.03],
      [0, 0.012],
    ],
    call: [
      [0.06, 0.12],
      [0.025, 0.09],
      [0.01, 0.03],
    ],
    bet: { top: 0.25, draws: 0.2, rest: 0.05 },
    raiseAfterFlop: { top: 0.08, draws: 0.05, rest: 0.02 },
    callAfterFlop: { top: 0.4, draws: 0.7, rest: 0.08 },
    callsBets: 0.85,
    chartsFit: true,
    playsOn: [0.78, 1],
    justCall: true,
    betsForYou: 'rarely',
    onlyBetsStrong: true,
  },
  maniac: {
    hands: 'a maniac’s likely hands',
    raise: [
      [0, 0.5],
      [0, 0.2],
      [0, 0.08],
    ],
    call: [
      [0.4, 0.6],
      [0.15, 0.45],
      [0.05, 0.2],
    ],
    bet: { top: 0.5, draws: 0.9, rest: 0.55 },
    raiseAfterFlop: { top: 0.3, draws: 0.6, rest: 0.25 },
    callAfterFlop: { top: 0.65, draws: 1, rest: 0.25 },
    callsBets: 1.2,
    chartsFit: false,
    playsOn: [0.78, 1.2],
    justCall: true,
    betsForYou: 'often',
    onlyBetsStrong: false,
  },
};

export const habitsOf = (types: Types, seat: number): Habits => HABITS[types[seat] ?? 'regular'];
