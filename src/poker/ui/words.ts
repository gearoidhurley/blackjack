// How seats, actions and numbers are written on screen.
import { BIG_BLIND } from '../training/table';
import type { Chart, Position, PreflopAction } from '../content/ranges';

const PLACES: Record<Position, string> = {
  UTG: 'under the gun',
  HJ: 'in the hijack',
  CO: 'in the cutoff',
  BTN: 'on the button',
  SB: 'in the small blind',
  BB: 'in the big blind',
};
const NAMES: Record<Position, string> = {
  UTG: 'Under the gun',
  HJ: 'The hijack',
  CO: 'The cutoff',
  BTN: 'The button',
  SB: 'The small blind',
  BB: 'The big blind',
};

export function situation(chart: Chart): string {
  if (chart.villain) return `${NAMES[chart.villain]} raises to ${chart.villainRaise}bb. You’re ${PLACES[chart.hero]}.`;
  if (chart.hero === 'UTG') return 'You’re first to act, under the gun.';
  return `Everyone folds to you ${PLACES[chart.hero]}.`;
}

export function actionLabel(chart: Chart, action: PreflopAction): string {
  if (action === 'fold') return 'Fold';
  if (action === 'call') return `Call ${chart.toCall}bb`;
  return `${chart.villain ? '3-bet' : 'Raise'} to ${chart.raiseTo}bb`;
}

export const actionName = (chart: Chart, action: PreflopAction) => (action === 'raise' && chart.villain ? '3-bet' : action);

/** Chips as big blinds: 5 chips is "2.5bb". */
export const bb = (chips: number) => `${chips / BIG_BLIND}bb`;

export const percent = (share: number) => `${Math.round(share * 100)}%`;
