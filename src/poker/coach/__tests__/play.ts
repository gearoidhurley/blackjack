import { decide } from '../../bots/decide';
import type { StyleId } from '../../bots/styles';
import { seededRng } from '../../engine/deck';
import { applyAction, startHand, type Action, type HandState } from '../../engine/hand';
import { viewToAct } from '../../engine/view';

export const SEATS: StyleId[] = ['regular', 'station', 'regular', 'maniac', 'nit', 'regular'];
export const TYPES = SEATS.map((style, seat) => (seat === 0 ? null : style));

/** Plays hands between bots, with `hero` in seat 0, and reports each of seat 0's decisions. */
export function playHands(
  hands: number,
  hero: StyleId,
  firstSeed: number,
  onDecision: (state: HandState, action: Action) => void,
) {
  for (let h = 0; h < hands; h++) {
    const rng = seededRng((firstSeed + h) * 31);
    let state = startHand({ stacks: Array(6).fill(200), button: h % 6, smallBlind: 1, bigBlind: 2, seed: firstSeed + h });
    while (state.toAct !== null) {
      const action = decide(viewToAct(state), state.toAct === 0 ? hero : SEATS[state.toAct], rng);
      if (state.toAct === 0) onDecision(state, action);
      state = applyAction(state, action);
    }
  }
}
