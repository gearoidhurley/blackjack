import type { Action } from '../engine/hand';
import { legalRaise, potShareBet, type PlayerView } from '../engine/view';

/** The two choices a drill offers in a played hand: fold or call, or else check or bet two thirds of the pot. */
export function choicesIn(view: PlayerView): [Action, Action] | null {
  if (!view.legal.check) return [{ type: 'fold' }, { type: 'call' }];
  const bet = legalRaise(view.legal, potShareBet(view, 2 / 3));
  return bet && [{ type: 'check' }, bet];
}
