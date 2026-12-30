// The four kinds of player, as numbers. Shares of hands are out of all starting
// hands: 0.05 means the best 5%. How the numbers are used is in decide.ts.
import type { Position } from '../engine/positions';

export type StyleId = 'station' | 'nit' | 'maniac' | 'regular';

/** What to do with a hand: raise the best ones, call with the next ones, fold the rest. */
export interface Plan {
  raise: number;
  /** Includes the hands that raise. */
  play: number;
}

export interface Style {
  name: string;
  summary: string;
  /** Follow the trainer's own charts for opening and for facing one raise. */
  usesCharts: boolean;
  /** Nobody has raised yet. `play` above `raise` means limping in. */
  open: Record<Position, Plan>;
  /** Facing one raise, a 3-bet, and anything bigger. */
  facing: { raise: Plan; threeBet: Plan; more: Plan };
  /** Opening raise in big blinds. */
  openSize: number;
  /** After the flop. Strengths are equity against one opponent. */
  betAt: number;
  raiseAt: number;
  /** Extra equity wanted above the pot odds before calling. Negative means calling too much. */
  caution: number;
  /** How seriously to take each bet and raise by others, as equity taken off. */
  respect: number;
  /** Chance of betting a weak hand when checked to, and of raising one. */
  bluff: number;
  bluffRaise: number;
  /** Usual bet as a share of the pot. */
  betSize: number;
}

const sameEverywhere = (plan: Plan): Record<Position, Plan> => ({ UTG: plan, HJ: plan, CO: plan, BTN: plan, SB: plan, BB: plan });

export const STYLES: Record<StyleId, Style> = {
  station: {
    name: 'Calling station',
    summary: 'Calls too much, rarely raises',
    usesCharts: false,
    open: sameEverywhere({ raise: 0.04, play: 0.55 }),
    facing: { raise: { raise: 0.015, play: 0.42 }, threeBet: { raise: 0.01, play: 0.2 }, more: { raise: 0.01, play: 0.06 } },
    openSize: 3,
    betAt: 0.74,
    raiseAt: 0.92,
    caution: -0.13,
    respect: 0.01,
    bluff: 0.03,
    bluffRaise: 0,
    betSize: 0.5,
  },
  nit: {
    name: 'Nit',
    summary: 'Plays few hands, folds to pressure',
    usesCharts: false,
    open: {
      UTG: { raise: 0.08, play: 0.08 },
      HJ: { raise: 0.09, play: 0.09 },
      CO: { raise: 0.12, play: 0.12 },
      BTN: { raise: 0.16, play: 0.16 },
      SB: { raise: 0.13, play: 0.13 },
      BB: { raise: 0.06, play: 1 },
    },
    facing: { raise: { raise: 0.025, play: 0.08 }, threeBet: { raise: 0.012, play: 0.03 }, more: { raise: 0.009, play: 0.012 } },
    openSize: 3,
    betAt: 0.68,
    raiseAt: 0.88,
    caution: 0.17,
    respect: 0.1,
    bluff: 0.06,
    bluffRaise: 0,
    betSize: 0.6,
  },
  maniac: {
    name: 'Maniac',
    summary: 'Raises and bluffs too much',
    usesCharts: false,
    open: sameEverywhere({ raise: 0.5, play: 0.55 }),
    facing: { raise: { raise: 0.18, play: 0.42 }, threeBet: { raise: 0.07, play: 0.2 }, more: { raise: 0.04, play: 0.08 } },
    openSize: 4,
    betAt: 0.52,
    raiseAt: 0.72,
    caution: -0.02,
    respect: 0.02,
    bluff: 0.5,
    bluffRaise: 0.14,
    betSize: 0.9,
  },
  regular: {
    name: 'Solid regular',
    summary: 'Sensible hands and bet sizes',
    usesCharts: true,
    // Used only where the charts stop, such as when someone limps.
    open: {
      UTG: { raise: 0.13, play: 0.13 },
      HJ: { raise: 0.15, play: 0.15 },
      CO: { raise: 0.18, play: 0.2 },
      BTN: { raise: 0.22, play: 0.28 },
      SB: { raise: 0.16, play: 0.24 },
      BB: { raise: 0.14, play: 1 },
    },
    facing: { raise: { raise: 0.05, play: 0.14 }, threeBet: { raise: 0.03, play: 0.09 }, more: { raise: 0.02, play: 0.035 } },
    openSize: 3,
    betAt: 0.6,
    raiseAt: 0.8,
    caution: 0.06,
    respect: 0.06,
    bluff: 0.28,
    bluffRaise: 0.05,
    betSize: 0.6,
  },
};
